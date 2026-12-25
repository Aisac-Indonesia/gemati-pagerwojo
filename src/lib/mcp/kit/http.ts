// Addresses and answers of the MCP servers and their sign-in. SERVER ONLY.
//
// The sign-in rules want the documents to repeat exactly the address a person
// typed in their AI app, so addresses are built from the host that was asked.
// The same code then works on the live site, a preview and localhost. Set
// MCP_PUBLIC_URL when a proxy hides the real host.

import type { Door } from "./types";

export const SCOPES: Record<Door, readonly [read: string, write: string]> = {
  user: ["mcp:read", "mcp:write"],
  admin: ["admin:read", "admin:write"],
};

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const first = (v: string | null): string => (v ?? "").split(",")[0]?.trim() ?? "";

export function originOf(req: Request): string {
  const fixed = process.env.MCP_PUBLIC_URL?.trim();
  if (fixed) return new URL(fixed).origin;
  const host = first(req.headers.get("x-forwarded-host")) || first(req.headers.get("host")) || new URL(req.url).host;
  const proto = first(req.headers.get("x-forwarded-proto")) || (LOCAL_HOST.test(host) ? "http" : "https");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

export interface Addresses {
  origin: string;
  /** origin + base: everything of the kit stands below it. */
  root: string;
  resource: Record<Door, string>;
}

export function addressesOf(req: Request, base = ""): Addresses {
  const origin = originOf(req);
  const root = origin + base;
  return { origin, root, resource: { user: `${root}/mcp`, admin: `${root}/mcp/admin` } };
}

/** Called from other sites (browser based AI apps). They read no cookie, only a bearer token or a one-time code. */
export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

export const publicJson = (body: unknown, status = 200, headers: Record<string, string> = {}): Response => json(body, status, { ...CORS, ...headers });

/** RFC 6749 §5.2. */
export const oauthError = (error: string, description: string, status = 400): Response => publicJson({ error, error_description: description }, status);

export const rpcError = (status: number, code: number, message: string, headers: Record<string, string> = {}): Response =>
  publicJson({ jsonrpc: "2.0", error: { code, message }, id: null }, status, headers);

/** 401 that makes an AI app start the sign-in (RFC 9728 §5.1). */
export function unauthorized(a: Addresses, base: string, door: Door, hadToken: boolean, canSignIn: boolean): Response {
  const parts = [
    ...(hadToken ? [`error="invalid_token"`, `error_description="The access token is expired, revoked or not for this server"`] : []),
    ...(canSignIn ? [`resource_metadata="${a.origin}${base}/.well-known/oauth-protected-resource/mcp${door === "admin" ? "/admin" : ""}"`, `scope="${SCOPES[door].join(" ")}"`] : []),
  ];
  return publicJson({ error: hadToken ? "invalid_token" : "unauthorized", error_description: "Sign in to use this server." }, 401, { "WWW-Authenticate": `Bearer${parts.length ? ` ${parts.join(", ")}` : ""}` });
}

/** The caller's address, cut to its network, for counting requests. */
export function networkOf(req: Request): string {
  const ip = first(req.headers.get("x-forwarded-for")) || first(req.headers.get("x-real-ip")) || "unknown";
  return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip.split(".").slice(0, 3).join(".");
}

const windows = new Map<string, { from: number; count: number }>();

/** Fixed window per process. Returns the seconds to wait, or 0. */
export function tooMany(key: string, limit: number, windowSec: number): number {
  const now = Date.now();
  if (windows.size > 5000) for (const [k, w] of windows) if (now - w.from > 3_600_000) windows.delete(k);
  const w = windows.get(key);
  if (!w || now - w.from >= windowSec * 1000) {
    windows.set(key, { from: now, count: 1 });
    return 0;
  }
  w.count += 1;
  return w.count > limit ? Math.max(1, Math.ceil((w.from + windowSec * 1000 - now) / 1000)) : 0;
}
