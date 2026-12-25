// Sign-in for connected AI apps: OAuth 2.1 with PKCE for public clients, as the
// MCP authorization spec asks. SERVER ONLY.
//
//   app → /mcp/oauth/authorize (the person allows it) → one-time code
//   code → /mcp/oauth/token → access token + refresh token
//
// /mcp and /mcp/admin are two resources. A token carries the one it was made
// for and opens nothing else, so a connection made for daily use can never
// reach the admin tools, whatever role its owner has. Only SHA-256 hashes of
// codes and tokens are stored; a refresh token works once.

import { createHash, randomUUID } from "node:crypto";
import { addressesOf, json, networkOf, oauthError, publicJson, SCOPES, tooMany, type Addresses } from "./http";
import { connectionsPage, consentPage, html, messagePage } from "./pages";
import type { Asked, Client, Store } from "./store";
import type { Door, McpApp, Person } from "./types";

const MINUTE = 60_000;
const DAY = 86_400_000;
/** An admin connection has to be renewed sooner. */
const LIFE: Record<Door, { access: number; refresh: number }> = {
  user: { access: 60 * MINUTE, refresh: 60 * DAY },
  admin: { access: 20 * MINUTE, refresh: 7 * DAY },
};

// ─── Return addresses ─────────────────────────────────────────────────

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Desktop editors come back through their own address. Anything else (javascript:, data: …) is refused. */
const APP_SCHEMES = new Set(["cursor:", "vscode:", "vscode-insiders:", "windsurf:", "zed:", "claude:"]);

export function isLoopback(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && LOOPBACK.has(u.hostname);
  } catch {
    return false;
  }
}

export function isAllowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 1000 || uri.includes("#")) return false;
  try {
    const u = new URL(uri);
    if (u.username || u.password) return false;
    return u.protocol === "https:" || isLoopback(uri) || APP_SCHEMES.has(u.protocol);
  } catch {
    return false;
  }
}

/** Exact match; on the person's own computer the port may differ (RFC 8252 §7.3). */
export function redirectMatches(registered: readonly string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  if (!isLoopback(asked)) return false;
  const a = new URL(asked);
  return registered.some((uri) => {
    if (!isLoopback(uri)) return false;
    const r = new URL(uri);
    return r.hostname === a.hostname && r.pathname === a.pathname && r.search === a.search;
  });
}

/** What the person reads as "goes back to": claude.ai, localhost, cursor. */
export function redirectHost(uri: string): string {
  const u = new URL(uri);
  return APP_SCHEMES.has(u.protocol) ? u.protocol.slice(0, -1) : u.hostname;
}

function returnUrl(redirectUri: string, issuer: string, answer: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries({ ...answer, iss: issuer })) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
}

/**
 * The app chose its name itself, and the consent page shows it in quotes: one
 * short line, no invisible characters, no stacked accents, no quotes of its own.
 */
const cleanName = (v: unknown): string =>
  [
    ...(typeof v === "string" ? v : "")
      .replace(/[\p{C}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800"“”„«»]/gu, " ")
      .replace(/(\p{M}{2})\p{M}+/gu, "$1")
      .replace(/\s+/g, " ")
      .trim(),
  ]
    .slice(0, 40)
    .join("");

// ─── The question ─────────────────────────────────────────────────────

type Check = { asked: Asked } | { reason: "unknown_app" | "bad_return_address" | "bad_request"; backTo?: string };

function doorOf(p: URLSearchParams, a: Addresses): Door | null {
  const resource = p.get("resource")?.replace(/\/$/, "");
  if (resource) return resource === a.resource.user ? "user" : resource === a.resource.admin ? "admin" : null;
  // An app that does not name the server: only the admin scopes can mean the admin server.
  const scopes = (p.get("scope") ?? "").split(/\s+/);
  return scopes.some((s) => SCOPES.admin.includes(s)) && !scopes.some((s) => SCOPES.user.includes(s)) ? "admin" : "user";
}

function check(p: URLSearchParams, client: Client | null, a: Addresses): Check {
  if (!client) return { reason: "unknown_app" };
  const redirectUri = p.get("redirect_uri") ?? "";
  if (!isAllowedRedirect(redirectUri) || !redirectMatches(client.redirectUris, redirectUri)) return { reason: "bad_return_address" };

  const state = p.get("state");
  const refuse = (error: string, description: string): Check => ({ reason: "bad_request", backTo: returnUrl(redirectUri, a.root, { error, error_description: description, state }) });
  if (p.get("response_type") !== "code") return refuse("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = p.get("code_challenge") ?? "";
  if (p.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return refuse("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  const door = doorOf(p, a);
  if (!door) return refuse("invalid_target", `This site only has ${a.resource.user} and ${a.resource.admin}.`);

  // Unknown scopes (offline_access …) are left out, as RFC 6749 §3.3 allows.
  const [read, write] = SCOPES[door];
  const wanted = (p.get("scope") ?? "").split(/\s+/).filter((s) => [...SCOPES.user, ...SCOPES.admin].includes(s));
  const scope = wanted.length === 0 || wanted.includes(write) ? `${read} ${write}` : wanted.includes(read) ? read : "";
  if (!scope) return refuse("invalid_scope", `Supported scopes: ${read} ${write}.`);
  return { asked: { clientId: client.id, clientName: client.name, redirectUri, state, challenge, scope, resource: a.resource[door], door } };
}

// ─── Endpoints ────────────────────────────────────────────────────────

export function createOAuth<P extends Person>(app: McpApp<P>, store: Store) {
  const base = app.base ?? "";
  const frontOrigin = app.consentUrl ? new URL(app.consentUrl).origin : null;
  /** The separate front end may call these two addresses with its own token. */
  const frontCors: Record<string, string> = frontOrigin
    ? { "Access-Control-Allow-Origin": frontOrigin, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" }
    : {};

  /** The person may (still) use this server. */
  async function allowed(userId: string, door: Door): Promise<P | null> {
    const person = await app.loadPerson(userId);
    return person && (door === "user" || person.isAdmin) ? person : null;
  }

  const wantsJson = (req: Request): boolean => (req.headers.get("accept") ?? "").includes("application/json") || (req.headers.get("content-type") ?? "").includes("application/json");
  const problem = (req: Request, reason: Parameters<typeof messagePage>[1], status: number, extra: { backTo?: string | undefined; retry?: string } = {}): Response =>
    wantsJson(req) ? json({ success: false, reason, backTo: extra.backTo ?? null }, status, frontCors) : html(messagePage(app, reason, extra), status);

  /** A form of another site must not be able to answer for the person. */
  function isForeign(req: Request, a: Addresses): boolean {
    const from = req.headers.get("origin");
    return from !== null && from !== a.origin && from !== frontOrigin;
  }

  async function authorize(req: Request): Promise<Response> {
    const a = addressesOf(req, base);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: frontCors });
    if (!(await store.ready())) return problem(req, "not_active", 503);
    if (req.method !== "GET" && req.method !== "POST") return oauthError("invalid_request", "Use GET or POST.", 405);

    const here = new URL(req.url);
    if (req.method === "GET" && app.consentUrl && !wantsJson(req)) return Response.redirect(`${app.consentUrl}${here.search}`, 302);
    if (req.method === "POST" && isForeign(req, a)) return problem(req, "bad_request", 403);

    const userId = await app.sessionPersonId(req);
    const person = userId ? await app.loadPerson(userId) : null;
    if (!userId || !person) {
      if (wantsJson(req)) return json({ success: false, reason: "signin" }, 401, frontCors);
      const back = `${base}/mcp/oauth/authorize${here.search}`;
      return html(messagePage(app, "signin", { login: app.loginUrl(back, a.origin) ?? undefined, retry: back }), 401);
    }
    if (tooMany(`ask:${userId}`, 30, 60)) return problem(req, "too_many", 429);

    if (req.method === "GET") {
      const checked = check(here.searchParams, await store.findClient(here.searchParams.get("client_id") ?? ""), a);
      if ("reason" in checked) return problem(req, checked.reason, 400, { backTo: checked.backTo });
      const { asked } = checked;
      if (asked.door === "admin" && !person.isAdmin) return problem(req, "not_admin", 403, { backTo: returnUrl(asked.redirectUri, a.root, { error: "access_denied", error_description: "This account is not an administrator.", state: asked.state }) });
      const ask = await store.keep("ask", userId, asked, 10 * MINUTE);
      const question = {
        ask,
        door: asked.door,
        app: { name: asked.clientName, host: redirectHost(asked.redirectUri), local: isLoopback(asked.redirectUri) },
        asksToWrite: asked.scope.includes(" "),
        account: { name: person.name, email: person.email, role: person.role },
      };
      return wantsJson(req) ? json({ success: true, ...question }, 200, frontCors) : html(consentPage(app, question, `${base}/mcp/oauth/authorize`, person));
    }

    // The answer: `ask` proves that this very page was shown to this very person.
    const body = await fields(req);
    const taken = await store.take("ask", body.get("ask") ?? "", randomUUID());
    if (!taken || "again" in taken || taken.userId !== userId) return problem(req, "expired", 400);
    const { asked } = taken;
    const allow = body.get("answer") === "allow";
    if (allow && asked.door === "admin" && !person.isAdmin) return problem(req, "not_admin", 403);
    const [read] = SCOPES[asked.door];
    // Never more than the app asked for; the person may allow less.
    const scope = body.get("write") === "yes" ? asked.scope : read;
    const to = allow
      ? returnUrl(asked.redirectUri, a.root, { code: await store.keep("code", userId, { ...asked, scope }, 5 * MINUTE), state: asked.state })
      : returnUrl(asked.redirectUri, a.root, { error: "access_denied", error_description: "The user said no.", state: asked.state });
    if (wantsJson(req)) return json({ success: true, redirect: to }, 200, frontCors);
    // A page that moves on by itself, not a redirect: browsers hold a form to `form-action`
    // through every hop after it, also the ones behind the app's own return address.
    return html(messagePage(app, allow ? "done" : "refused", { backTo: to, go: true }));
  }

  /** Dynamic Client Registration (RFC 7591). It gives no access: a person still has to allow the app. */
  async function register(req: Request): Promise<Response> {
    if (!(await store.ready())) return oauthError("temporarily_unavailable", "Connecting AI apps is not active on this site yet.", 503);
    const wait = tooMany(`register:${networkOf(req)}`, 300, 3600) || tooMany("register", 3000, 3600);
    if (wait) return publicJson({ error: "temporarily_unavailable" }, 429, { "Retry-After": String(wait) });
    const text = await req.text().catch(() => "");
    if (text.length > 20_000) return oauthError("invalid_client_metadata", "The registration is too large.", 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
    } catch {
      return oauthError("invalid_client_metadata", "Send a JSON object.");
    }
    // An app may name addresses for several systems: the ones that are not safe here are left out.
    const uris = Array.isArray(body.redirect_uris) && body.redirect_uris.length <= 20 ? body.redirect_uris.filter(isAllowedRedirect) : [];
    if (uris.length === 0) {
      return oauthError("invalid_redirect_uri", "redirect_uris: up to 20 addresses with https, http on localhost, or a known editor scheme.");
    }
    const client = await store.addClient(cleanName(body.client_name) || redirectHost(String(uris[0])) || "AI app", uris);
    return publicJson(
      { client_id: client.id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: client.name, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
      201,
    );
  }

  async function newPair(grantId: string, door: Door, scope: string, after?: { token: string; mark: string }): Promise<Response> {
    const { access, refresh } = await store.addTokens(grantId, LIFE[door].access, LIFE[door].refresh, after);
    return publicJson({ access_token: access, token_type: "Bearer", expires_in: LIFE[door].access / 1000, refresh_token: refresh, scope });
  }

  const invalidGrant = (): Response => oauthError("invalid_grant", "The code or refresh token is expired, already used or does not belong to this app.");

  /** A one-time code or a refresh token becomes an access token. Called by the AI app itself. */
  async function token(req: Request): Promise<Response> {
    if (!(await store.ready())) return oauthError("temporarily_unavailable", "Connecting AI apps is not active on this site yet.", 503);
    const wait = tooMany(`token:${networkOf(req)}`, 300, 60);
    if (wait) return publicJson({ error: "temporarily_unavailable" }, 429, { "Retry-After": String(wait) });
    if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/x-www-form-urlencoded")) return oauthError("invalid_request", "Send application/x-www-form-urlencoded.");
    const p = new URLSearchParams((await req.text()).slice(0, 10_000));
    const get = (k: string): string => p.get(k) ?? "";
    const resource = p.get("resource")?.replace(/\/$/, "") ?? null;

    if (get("grant_type") === "authorization_code") {
      const grantId = randomUUID();
      const taken = await store.take("code", get("code"), grantId);
      if (!taken) return invalidGrant();
      if ("again" in taken) {
        // Shown twice: somebody else may hold it, so what the first one received stops too (RFC 6749 §4.1.2).
        await store.revoke(taken.again, "reuse");
        return invalidGrant();
      }
      const { asked, userId } = taken;
      const proof = createHash("sha256").update(get("code_verifier")).digest("base64url");
      if (asked.clientId !== get("client_id") || asked.redirectUri !== get("redirect_uri") || asked.challenge !== proof) return invalidGrant();
      if (resource && resource !== asked.resource) return oauthError("invalid_target", "The code was made for another server.");
      if (!(await allowed(userId, asked.door))) return invalidGrant();
      await store.addGrant(grantId, userId, asked, redirectHost(asked.redirectUri));
      const pair = await newPair(grantId, asked.door, asked.scope);
      if (!(await store.shownAgain(get("code")))) return pair;
      await store.revoke(grantId, "reuse");
      return invalidGrant();
    }

    if (get("grant_type") === "refresh_token") {
      const found = await store.useRefresh(get("refresh_token"), get("client_id"));
      if (!found) return invalidGrant();
      if (found.use === "copy") {
        await store.revoke(found.grant.id, "reuse");
        return invalidGrant();
      }
      if (resource && resource !== found.grant.resource) return oauthError("invalid_target", "The token was made for another server.");
      if (!(await allowed(found.grant.userId, found.grant.door))) return invalidGrant();
      return newPair(found.grant.id, found.grant.door, found.grant.scope, { token: get("refresh_token"), mark: found.mark });
    }
    return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  }

  /** The app signs off (RFC 7009). An unknown token is answered like a known one. */
  async function revoke(req: Request): Promise<Response> {
    if (!(await store.ready())) return oauthError("temporarily_unavailable", "Connecting AI apps is not active on this site yet.", 503);
    const p = new URLSearchParams((await req.text()).slice(0, 10_000));
    const grantId = p.get("token") ? await store.grantOfToken(p.get("token") ?? "", p.get("client_id") ?? "") : null;
    if (grantId) await store.revoke(grantId, "app");
    return publicJson({});
  }

  /** The person's own page: the addresses to connect, what is connected, and a button to cut it off. */
  async function connections(req: Request): Promise<Response> {
    const a = addressesOf(req, base);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: frontCors });
    if (req.method === "POST" && isForeign(req, a)) return problem(req, "bad_request", 403);
    const userId = await app.sessionPersonId(req);
    const person = userId ? await app.loadPerson(userId) : null;
    if (!userId || !person) {
      if (wantsJson(req)) return json({ success: false, reason: "signin" }, 401, frontCors);
      const back = `${base}/mcp/connections`;
      return html(messagePage(app, "signin", { login: app.loginUrl(back, a.origin) ?? undefined, retry: back }), 401);
    }
    const ready = await store.ready();
    if (req.method === "POST") {
      const id = (await fields(req)).get("disconnect") ?? "";
      if (ready && id) await store.disconnect(id, userId);
      return wantsJson(req) ? json({ success: true }, 200, frontCors) : new Response(null, { status: 303, headers: { Location: `${base}/mcp/connections`, "Cache-Control": "no-store" } });
    }
    const data = {
      ready,
      addresses: { user: a.resource.user, admin: person.isAdmin ? a.resource.admin : null },
      connections: ready ? (await store.list(userId)).map((c) => ({ ...c, canWrite: c.scope.includes(" ") })) : [],
    };
    return wantsJson(req) ? json({ success: true, ...data }, 200, frontCors) : html(connectionsPage(app, data, `${base}/mcp/connections`));
  }

  /** RFC 9728: which sign-in server belongs to a resource. */
  const resourceDocument = (a: Addresses, door: Door) => ({
    resource: a.resource[door],
    resource_name: door === "admin" ? `${app.name} (admin)` : app.name,
    authorization_servers: [a.root],
    scopes_supported: [...SCOPES[door]],
    bearer_methods_supported: ["header"],
  });

  /** RFC 8414: the sign-in server itself. */
  const serverDocument = (a: Addresses) => ({
    issuer: a.root,
    authorization_endpoint: `${a.root}/mcp/oauth/authorize`,
    token_endpoint: `${a.root}/mcp/oauth/token`,
    registration_endpoint: `${a.root}/mcp/oauth/register`,
    revocation_endpoint: `${a.root}/mcp/oauth/revoke`,
    scopes_supported: [...SCOPES.user, ...SCOPES.admin],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  });

  return { authorize, register, token, revoke, connections, resourceDocument, serverDocument };
}

/** Form fields or a flat JSON object. */
async function fields(req: Request): Promise<URLSearchParams> {
  const text = (await req.text().catch(() => "")).slice(0, 20_000);
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return new URLSearchParams(text);
  try {
    return new URLSearchParams(Object.entries(JSON.parse(text) as Record<string, unknown>).map(([k, v]) => [k, v === true ? "yes" : String(v ?? "")]));
  } catch {
    return new URLSearchParams();
  }
}
