// What an answer of the app's own API means for an AI: its data, or a Refused
// with the reason the app gave. SERVER ONLY.

import { clean, cleanText } from "./clean";
import { Refused, type Person } from "./types";

/** Some apps pass on what their database said. The AI gets the meaning, not the text. */
const DATABASE = /violates|SQLSTATE|SQLITE_|\bER_[A-Z]{3,}|\bP2\d{3}\b|invocation:|syntax error at|duplicate (?:key|entry)|(?:relation|column|constraint) ["`]/i;

function plain(text: string): string {
  if (!DATABASE.test(text)) return cleanText(text).slice(0, 500);
  if (/duplicate|unique/i.test(text)) return "something with these values already exists";
  return /foreign key/i.test(text) ? "it points to a record that does not exist, or other records still belong to it" : "the database did not accept these values";
}

const words = (v: unknown): string | null => {
  if (typeof v === "string") return v ? plain(v) : null;
  if (Array.isArray(v)) return v.map(words).filter(Boolean).join("; ").slice(0, 500) || null;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return words(o.message) ?? words(o.error) ?? words(o.errors) ?? words(o.issues) ?? plain(JSON.stringify(clean(v)));
  }
  return null;
};

const TELLS = /^(error|errors|message|code|status|statusCode|details|issues|field|fieldErrors|success|ok)$/;

/**
 * Many apps answer a failed action with { error: "…" } or { success: false }
 * instead of throwing. A record that happens to have an `error` column is left alone.
 */
export function accepted<T>(value: T): T {
  // Plain objects only: a Response has an `ok` of its own and is read elsewhere.
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype || "id" in value) return value;
  const o = value as Record<string, unknown>;
  const failed = o.success === false || o.ok === false || (/^(error|failed)$/i.test(String(o.status)) && typeof o.message === "string") || (Boolean(o.error) && Object.entries(o).every(([k, v]) => TELLS.test(k) || v === null || v === undefined));
  if (failed) throw new Refused(words(o.message ?? o.error ?? o.errors ?? o.issues) ?? "The app did not accept this.");
  return value;
}

/** A redirect to the login page, or one that carries an error, means no. */
export function isRefusal(to: string): boolean {
  const u = new URL(to || "/", "http://site");
  return /\/(login|masuk|sign-?in|auth|unauthori[sz]ed|forbidden)\/?$/i.test(u.pathname) || u.searchParams.has("error");
}

export async function readResponse(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  const isJson = type.includes("json");
  if (type.startsWith("text/event-stream")) {
    await res.body?.cancel();
    throw new Refused("This answers as a live stream. Use it on the site.");
  }
  if (res.ok && !isJson && !type.startsWith("text/")) {
    const bytes = (await res.arrayBuffer()).byteLength;
    return bytes ? { file: type || "unknown", bytes, note: "Files are not sent here. Open it on the site." } : { done: true };
  }
  const text = await res.text();
  let data: unknown = text;
  if (isJson || /^\s*[[{]/.test(text)) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (res.ok) return data === "" ? { done: true } : accepted(data);
  if (res.status >= 300 && res.status < 400) {
    if (isRefusal(res.headers.get("location") ?? "")) throw new Refused("Not allowed for this account.");
    return { done: true };
  }
  if (res.status >= 500) throw new Error(`answered ${res.status}: ${text.slice(0, 300)}`);
  throw new Refused(`${res.status === 401 || res.status === 403 ? "Not allowed for this account" : res.status === 404 ? "Not found" : "Refused"}: ${words(data) || res.status}`);
}

/**
 * Fields as a browser sends them: lists as repeated fields, and nothing at all
 * for `false`, like an empty checkbox. `true` becomes "true"; pass "on" where the
 * app compares with that.
 */
export function form(fields: Record<string, unknown>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const one of Array.isArray(v) ? v : [v]) {
      if (one === undefined || one === null || one === false) continue;
      if (one instanceof Blob) f.append(k, one);
      else f.append(k, one instanceof Date ? one.toISOString() : typeof one === "object" ? JSON.stringify(one) : String(one));
    }
  }
  return f;
}

export interface HttpCall {
  /** Values for `:name` in the path. */
  params?: Record<string, string | number>;
  query?: Record<string, unknown>;
  body?: unknown;
}

/**
 * For Nest, Express and the like: a tool calls the app's own HTTP API on this
 * machine, so guards, validation and side effects stay the one and only version.
 *
 *   const api = createLoopback<Me>({
 *     address: () => `http://127.0.0.1:${port}/api`,          // never made from a request
 *     signIn: async (p) => ({ authorization: `Bearer ${jwt.sign({ sub: p.id }, { expiresIn: 60 })}` }),
 *   });
 *   run: ({ id }, { person }) => api(person, "GET", "/patients/:id", { params: { id } })
 */
export function createLoopback<P extends Person>(o: { address: () => string; signIn: (person: P) => Promise<Record<string, string>> }) {
  return async (person: P, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, c: HttpCall = {}): Promise<unknown> => {
    const filled = path.replace(/:(\w+)/g, (_all, k: string) => {
      const v = String(c.params?.[k] ?? "");
      if (!v || v === "." || v === "..") throw new Refused(`${k}: not right`);
      return encodeURIComponent(v);
    });
    const url = new URL(o.address().replace(/\/$/, "") + filled);
    for (const [k, v] of Object.entries(c.query ?? {})) if (v !== undefined && v !== null && v !== "") for (const one of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(one));
    const isForm = c.body instanceof FormData;
    const res = await fetch(url, {
      method,
      redirect: "manual",
      headers: { accept: "application/json", ...(c.body === undefined || isForm ? {} : { "content-type": "application/json" }), ...(await o.signIn(person)) },
      ...(c.body === undefined ? {} : { body: isForm ? (c.body as FormData) : JSON.stringify(c.body) }),
      signal: AbortSignal.timeout(55_000),
    });
    return readResponse(res);
  };
}
