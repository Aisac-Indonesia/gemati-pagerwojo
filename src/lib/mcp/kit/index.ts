// The two MCP servers of a site and their sign-in, as one function from Request
// to Response. SERVER ONLY.
//
//   POST /mcp                     tools for the person's own data
//   POST /mcp/admin               tools for administrators; needs its own permission
//   /mcp/connections              the person's page: addresses, connected apps
//   /mcp/oauth/*                  sign-in for AI apps
//   /.well-known/oauth-*          how AI apps find that sign-in
//
// Every request stands alone, nothing is kept between two calls. The person is
// read from the database each time, so a blocked account or a removed admin
// role counts at once. Off switches: MCP_DISABLED=1, MCP_ADMIN_DISABLED=1.

import { timingSafeEqual, webcrypto } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { addressesOf, CORS, networkOf, oauthError, publicJson, rpcError, tooMany, unauthorized, type Addresses } from "./http";
import { createOAuth } from "./oauth";
import { html, messagePage } from "./pages";
import { buildServer, checkApp } from "./server";
import { createStore, sha256 } from "./store";
import type { Door, McpApp, Person } from "./types";

export { act, actingPerson, forActing } from "./acting";
export { defineOp, Refused } from "./types";
export type { Ctx, Door, Kind, McpApp, Module, Op, Person } from "./types";
export type { Sql } from "./store";

// The SDK expects it; Node 18 does not have it yet.
(globalThis as { crypto?: unknown }).crypto ??= webcrypto;

const PER_MINUTE = 180;
const MAX_BODY = 5_000_000;

function bearer(req: Request): string | null {
  return /^bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;
}

const same = (a: string, b: string): boolean => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
const on = (name: string): boolean => /^(1|true|yes)$/i.test(process.env[name] ?? "");

export function createMcp<P extends Person>(app: McpApp<P>) {
  checkApp(app);
  const base = app.base ?? "";
  const store = app.sql ? createStore(app.sql, app.dialect, app.createTables !== false) : null;
  const oauth = store ? createOAuth(app, store) : null;

  type Entry = { person: P; canWrite: boolean; app: string } | { stop: Response };
  const off = (): Entry => ({ stop: rpcError(503, -32000, "This server is not active on this site yet.") });

  /** Who is calling, and may they use this server. */
  async function enter(req: Request, door: Door, a: Addresses): Promise<Entry> {
    if (on("MCP_DISABLED") || (door === "admin" && on("MCP_ADMIN_DISABLED"))) return off();
    const token = bearer(req);

    if (door === "user" && app.open && !token) return { person: app.open, canWrite: false, app: "guest" };
    if (door === "admin" && app.adminToken) {
      const { value, person } = app.adminToken;
      if (!value || value.length < 32) return off();
      if (token && same(token, value)) return { person, canWrite: true, app: "admin token" };
      if (!store) return { stop: unauthorized(a, base, door, token !== null, false) };
    }

    if (!token && door === "user" && app.cookieOnUserDoor) {
      // The cookie travels by itself, so a page of another site must not be able to use it.
      const from = req.headers.get("origin");
      if (from !== null && from !== a.origin) return { stop: rpcError(403, -32000, "Cross-origin requests are not allowed.") };
      const id = await app.sessionPersonId(req);
      const person = id ? await app.loadPerson(id) : null;
      if (person) return { person, canWrite: true, app: app.name };
    }

    const refuse = (): Entry => ({ stop: unauthorized(a, base, door, token !== null, store !== null) });
    if (token && !token.startsWith("mcp-at-")) {
      const own = await app.apiToken?.(token, door);
      const person = own ? await app.loadPerson(own.personId) : null;
      return own && person && (door === "user" || person.isAdmin) ? { person, canWrite: own.canWrite, app: own.app } : refuse();
    }
    if (!store) return refuse();
    if (!(await store.ready())) return off();
    const grant = token ? await store.grantOfAccess(token) : null;
    // A token opens only the server it was made for.
    if (!grant || grant.door !== door || grant.resource !== a.resource[door]) return refuse();
    const person = await app.loadPerson(grant.userId);
    if (!person || (door === "admin" && !person.isAdmin)) return refuse();
    return { person, canWrite: grant.scope.includes(" "), app: grant.clientName };
  }

  async function serve(req: Request, door: Door): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const a = addressesOf(req, base);
    const entry = await enter(req, door, a);
    if ("stop" in entry) return entry.stop;
    // No stream from server to app: every answer comes with its request.
    if (req.method !== "POST") return rpcError(405, -32000, "Method not allowed", { Allow: "POST, OPTIONS" });
    const wait = tooMany(`${door}:${entry.app === "guest" ? networkOf(req) : entry.person.id}`, PER_MINUTE, 60);
    if (wait) return publicJson({ error: "too_many_requests" }, 429, { "Retry-After": String(wait) });

    const text = await req.text();
    if (text.length > MAX_BODY) return rpcError(413, -32600, "The request is too large.");
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return rpcError(400, -32700, "Parse error: this is not JSON.");
    }
    // Batches left the protocol in 2025, and many calls would count as one here.
    if (Array.isArray(message)) return rpcError(400, -32600, "Send one message per request.");

    const server = buildServer(app, { person: entry.person, door, origin: a.origin, app: entry.app }, entry.canWrite, store);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport as Parameters<typeof server.connect>[0]);
    const res = await transport.handleRequest(req, { parsedBody: message });
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries({ ...CORS, "Cache-Control": "no-store" })) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  }

  function document(req: Request, path: string): Response | null {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (!oauth || req.method !== "GET") return null;
    const a = addressesOf(req, base);
    if (path.includes("/oauth-protected-resource")) return publicJson(oauth.resourceDocument(a, /\/mcp\/admin$/.test(path) ? "admin" : "user"));
    // Below a path some apps only look here, and expect the fields of OpenID.
    const extra = path.endsWith("/openid-configuration") ? { jwks_uri: `${a.root}/.well-known/mcp-jwks`, subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["RS256"] } : {};
    return publicJson({ ...oauth.serverDocument(a), ...extra });
  }

  /** Null when the address is not one of ours. */
  async function route(req: Request): Promise<Response | null> {
    const full = new URL(req.url).pathname.replace(/\/+$/, "");
    const wellKnown = full.startsWith("/.well-known/") || full.startsWith(`${base}/.well-known/`);
    if (wellKnown) {
      if (base && full === `${base}/.well-known/mcp-jwks`) return publicJson({ keys: [] });
      const known = /\/\.well-known\/(oauth-protected-resource|oauth-authorization-server)(\/|$)/.test(full) || (base !== "" && full === `${base}/.well-known/openid-configuration`);
      return known ? document(req, full) : null;
    }
    if (!full.startsWith(`${base}/mcp`)) return null;
    const path = full.slice(base.length);
    if (path === "/mcp") return serve(req, "user");
    if (path === "/mcp/admin") return serve(req, "admin");
    if (!oauth) return null;
    if (path === "/mcp/connections") return oauth.connections(req);
    if (path === "/mcp/oauth/authorize") return oauth.authorize(req);
    const action = { "/mcp/oauth/token": oauth.token, "/mcp/oauth/register": oauth.register, "/mcp/oauth/revoke": oauth.revoke }[path];
    if (!action) return null;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    return req.method === "POST" ? action(req) : publicJson({ error: "invalid_request", error_description: "Use POST." }, 405, { Allow: "POST, OPTIONS" });
  }

  async function tryHandle(req: Request): Promise<Response | null> {
    try {
      return await route(req);
    } catch (err) {
      console.error("[mcp] request failed:", err);
      if ((req.headers.get("accept") ?? "").includes("text/html")) return html(messagePage(app, "failed"), 500);
      // Not "invalid": an AI app would throw its connection away and ask the person to sign in again.
      return req.url.includes("/mcp/oauth/") ? oauthError("temporarily_unavailable", "Try again in a moment.", 503) : rpcError(500, -32603, "Internal error");
    }
  }

  return {
    /** For routes that only get these addresses. */
    handle: async (req: Request): Promise<Response> => (await tryHandle(req)) ?? publicJson({ error: "not_found" }, 404),
    /** For middleware in front of a whole site: null means "not mine, go on". */
    tryHandle,
    /** Call this when an account is closed, blocked or loses its admin role. */
    disconnectAll: async (userId: string): Promise<void> => {
      if (store && (await store.ready())) await store.disconnectAll(userId);
    },
  };
}
