// Lets a tool use the app's own route handlers and server actions, so their
// checks, validation and side effects stay the one and only version. SERVER ONLY.

import { NextRequest } from "next/server";
import { accepted, isRefusal, readResponse } from "./answers";
import { Refused } from "./types";

export { form } from "./answers";

export interface Call {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** As the browser would call it: "/api/notes/abc". */
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
  params?: Record<string, string | string[]>;
  headers?: Record<string, string>;
  origin?: string;
}

/** Call a route handler of this app in the same process. Combine with act(). */
export async function callRoute(handler: (...args: never[]) => unknown, c: Call): Promise<unknown> {
  const url = new URL(c.path, c.origin ?? "http://localhost");
  for (const [k, v] of Object.entries(c.query ?? {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, Array.isArray(v) ? v.join(",") : String(v));
  const method = c.method ?? "GET";
  const withBody = method !== "GET" && c.body !== undefined;
  const req = new NextRequest(url, {
    method,
    headers: { accept: "application/json", host: url.host, origin: url.origin, ...(withBody && !(c.body instanceof FormData) ? { "content-type": "application/json" } : {}), ...c.headers },
    ...(withBody ? { body: c.body instanceof FormData ? c.body : JSON.stringify(c.body) } : {}),
  });
  // Next 15+ gives params as a promise, older versions as an object: this is both.
  const params = Object.assign(Promise.resolve(c.params ?? {}), c.params);
  // redirect() and notFound() also work inside a handler.
  const res = await callAction(async () => handler(...([req, { params }] as never[])));
  return res instanceof Response ? readResponse(res) : { done: true };
}

/**
 * Run a server action. An answer with { error } or { success: false } is a refusal.
 * A redirect at its end means it worked, unless it leads to the login page or
 * carries an error. A guard that sends people to "/" looks the same as success:
 * check the role in the tool, or read the record back.
 */
export async function callAction<T>(work: () => Promise<T>): Promise<T | { done: true }> {
  try {
    return accepted(await work());
  } catch (err) {
    const digest = String((err as { digest?: unknown } | null)?.digest ?? "");
    if (digest.startsWith("NEXT_REDIRECT")) {
      // NEXT_REDIRECT;replace;/where;307; or, in older versions, NEXT_REDIRECT;replace;/where;false
      const to = digest.split(";").slice(2).filter((part) => !/^(\d{3}|true|false)?$/.test(part));
      if (isRefusal(to.join(";"))) throw new Refused("Not allowed for this account.");
      return { done: true };
    }
    if (digest === "NEXT_NOT_FOUND" || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")) throw new Refused("Not found.");
    if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK")) throw new Refused("Not allowed for this account.");
    throw err;
  }
}
