// Where connections are kept: five tables of their own (mcp_*). SERVER ONLY.
//
// Written so that the same statements run on PostgreSQL, MySQL and SQLite:
// times are epoch milliseconds, lists are JSON text, every value is bound as
// text, and each $n stands once and in order.

import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createTables, TABLE_NAMES } from "./tables";
import type { Door, Kind } from "./types";

export type Row = Record<string, unknown>;
export type Dialect = "pg" | "mysql" | "sqlite";
/** Runs one statement with $1, $2 … and returns its rows (none for a write). */
export type Sql = (text: string, values: (string | null)[]) => Promise<Row[]>;

export const sha256 = (v: string): string => createHash("sha256").update(v).digest("hex");
export const newSecret = (kind: "at" | "rt" | "code" | "ask" | "app"): string => `mcp-${kind}-${randomBytes(32).toString("base64url")}`;
/** The same two values each time for one use of a refresh token. Only who holds that token can work them out. */
const following = (kind: "at" | "rt", token: string, mark: string): string => `mcp-${kind}-${createHmac("sha256", token).update(`${kind} ${mark}`).digest("base64url")}`;

const DAY = 86_400_000;

/** Only for times this file counts itself, so they can stand in the statement. */
const at = (n: number): string => {
  if (!Number.isSafeInteger(n)) throw new Error("Not a time");
  return String(n);
};
const num = (v: unknown): number => Number(v ?? 0);
const str = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));

export interface Client {
  id: string;
  name: string;
  redirectUris: string[];
}

/** What an app asked for, checked, as it waits for the person's answer and then for the app. */
export interface Asked {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  challenge: string;
  scope: string;
  resource: string;
  door: Door;
}

export interface Grant {
  id: string;
  userId: string;
  door: Door;
  clientName: string;
  scope: string;
  resource: string;
}

export interface ConnectionItem {
  id: string;
  door: Door;
  name: string;
  host: string;
  scope: string;
  createdAt: number;
  lastUsedAt: number | null;
}

const toGrant = (r: Row): Grant => ({
  id: str(r.id),
  userId: str(r.user_id),
  door: r.door === "admin" ? "admin" : "user",
  clientName: str(r.client_name),
  scope: str(r.scope),
  resource: str(r.resource),
});

export type Store = ReturnType<typeof createStore>;

export function createStore(sql: Sql, dialect: Dialect = "pg", install = true) {
  const run: Sql = dialect === "pg" ? sql : (text, values) => sql(text.replace(/\$\d+/g, "?"), values);

  let isReady = false;
  let failedAt = 0;

  let problem: unknown = null;

  /** There, and this database user may write to them. */
  const usable = async (): Promise<boolean> => {
    const probe = sha256(randomUUID());
    try {
      await run("SELECT hash FROM mcp_tokens WHERE hash = $1", [probe]);
      await run("SELECT id FROM mcp_audit WHERE id = $1", [probe]);
      await run("INSERT INTO mcp_codes (hash, kind, user_id, request, expires_at) VALUES ($1, 'test', '-', '-', 0)", [probe]);
      const found = await run("SELECT hash FROM mcp_codes WHERE hash = $1", [probe]);
      await run("DELETE FROM mcp_codes WHERE hash = $1", [probe]);
      return found.length === 1;
    } catch (err) {
      problem = err;
      return false;
    }
  };

  /** Tables made by `db push` lack the lock that keeps them away from the browser on Supabase. */
  const lock = async (): Promise<void> => {
    const open = await run(`SELECT relname FROM pg_class WHERE relkind = 'r' AND NOT relrowsecurity AND relnamespace = current_schema()::regnamespace AND relname IN (${TABLE_NAMES.map((n) => `'${n}'`).join(", ")})`, []);
    for (const name of TABLE_NAMES) if (open.some((r) => r.relname === name)) await run(`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`, []);
  };

  return {
    /**
     * The first request creates the five tables of the kit when they are missing.
     * While they cannot be used, /mcp answers 503 and the rest of the app is untouched.
     */
    async ready(): Promise<boolean> {
      if (isReady) return true;
      if (Date.now() - failedAt < 15_000) return false;
      let there = await usable();
      if (!there && install) {
        for (const statement of createTables(dialect)) await run(statement, []).catch(() => undefined);
        there = await usable();
      }
      if (there && install && dialect === "pg") await lock().catch(() => undefined);
      if (!there) {
        failedAt = Date.now();
        console.error("[mcp] not active: the mcp_* tables are missing or this database user may not use them. See docs/MCP.md.", problem);
      }
      isReady = there;
      return there;
    },

    // ── Apps ────────────────────────────────────────────────────────

    async findClient(id: string): Promise<Client | null> {
      if (!id || id.length > 100) return null;
      const [r] = await run("SELECT client_id, name, redirect_uris FROM mcp_clients WHERE client_id = $1", [id]);
      return r ? { id: str(r.client_id), name: str(r.name), redirectUris: JSON.parse(str(r.redirect_uris)) as string[] } : null;
    },

    async addClient(name: string, redirectUris: string[]): Promise<Client> {
      const id = newSecret("app");
      const now = Date.now();
      // Registrations nobody finished are dropped after a week.
      await run(`DELETE FROM mcp_clients WHERE last_used_at IS NULL AND created_at < ${at(now - 7 * DAY)}`, []);
      await run(`INSERT INTO mcp_clients (client_id, name, redirect_uris, created_at) VALUES ($1, $2, $3, ${at(now)})`, [id, name, JSON.stringify(redirectUris)]);
      return { id, name, redirectUris };
    },

    // ── One-time values: the question on the page, then the code for the app ──

    async keep(kind: "ask" | "code", userId: string, asked: Asked, ttlMs: number): Promise<string> {
      const secret = newSecret(kind);
      const now = Date.now();
      await run(`DELETE FROM mcp_codes WHERE expires_at < ${at(now - DAY)}`, []);
      await run(`INSERT INTO mcp_codes (hash, kind, user_id, request, expires_at) VALUES ($1, $2, $3, $4, ${at(now + ttlMs)})`, [sha256(secret), kind, userId, JSON.stringify(asked)]);
      return secret;
    },

    /** Used up by the first who shows it. `again`: it was used before, by the grant of that id. */
    async take(kind: "ask" | "code", secret: string, usedBy: string): Promise<{ userId: string; asked: Asked } | { again: string } | null> {
      const hash = sha256(secret);
      const now = Date.now();
      await run(`UPDATE mcp_codes SET used_at = ${at(now)}, used_by = $1 WHERE hash = $2 AND kind = $3 AND used_at IS NULL AND expires_at > ${at(now)}`, [usedBy, hash, kind]);
      const [r] = await run("SELECT user_id, request, used_by FROM mcp_codes WHERE hash = $1 AND kind = $2 AND used_at IS NOT NULL", [hash, kind]);
      if (!r) return null;
      if (r.used_by !== usedBy) {
        // The first one may still be at work: this mark tells it, see shownAgain().
        await run("UPDATE mcp_codes SET used_by = 'again' WHERE hash = $1", [hash]);
        return { again: str(r.used_by) };
      }
      return { userId: str(r.user_id), asked: JSON.parse(str(r.request)) as Asked };
    },

    async shownAgain(code: string): Promise<boolean> {
      const [r] = await run("SELECT used_by FROM mcp_codes WHERE hash = $1", [sha256(code)]);
      return r?.used_by === "again";
    },

    // ── Connections ─────────────────────────────────────────────────

    async addGrant(id: string, userId: string, asked: Asked, redirectHost: string): Promise<void> {
      const now = Date.now();
      await run(
        `INSERT INTO mcp_grants (id, user_id, door, client_id, client_name, redirect_host, scope, resource, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${at(now)})`,
        [id, userId, asked.door, asked.clientId, asked.clientName, redirectHost, asked.scope, asked.resource],
      );
      await run(`UPDATE mcp_clients SET last_used_at = ${at(now)} WHERE client_id = $1`, [asked.clientId]);
    },

    /** `after`: the refresh token it replaces. Asked twice, an app that lost the answer gets the same pair, so one token never becomes two chains. */
    async addTokens(grantId: string, accessMs: number, refreshMs: number, after?: { token: string; mark: string }): Promise<{ access: string; refresh: string }> {
      const now = Date.now();
      const pair = after ? { access: following("at", after.token, after.mark), refresh: following("rt", after.token, after.mark) } : { access: newSecret("at"), refresh: newSecret("rt") };
      const there = async (): Promise<boolean> => (await run("SELECT hash FROM mcp_tokens WHERE hash = $1", [sha256(pair.access)])).length > 0;
      if (after && (await there())) return pair;
      try {
        await run(
          `INSERT INTO mcp_tokens (hash, grant_id, kind, created_at, expires_at) VALUES ($1, $2, 'access', ${at(now)}, ${at(now + accessMs)}), ($3, $4, 'refresh', ${at(now)}, ${at(now + refreshMs)})`,
          [sha256(pair.access), grantId, sha256(pair.refresh), grantId],
        );
      } catch (err) {
        // Both requests at the same moment: the other one was faster.
        if (!after || !(await there())) throw err;
      }
      await run(`DELETE FROM mcp_tokens WHERE grant_id = $1 AND expires_at < ${at(now)}`, [grantId]);
      return pair;
    },

    async grantOfAccess(token: string): Promise<Grant | null> {
      const now = Date.now();
      const [r] = await run(
        `SELECT g.id, g.user_id, g.door, g.client_name, g.scope, g.resource, g.last_used_at FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id
         WHERE t.hash = $1 AND t.kind = 'access' AND t.expires_at > ${at(now)} AND g.revoked_at IS NULL`,
        [sha256(token)],
      );
      if (!r) return null;
      if (num(r.last_used_at) < now - 5 * 60_000) await run(`UPDATE mcp_grants SET last_used_at = ${at(now)} WHERE id = $1`, [str(r.id)]);
      return toGrant(r);
    },

    /** The connection of a refresh token, and whether this is its first use. */
    async useRefresh(token: string, clientId: string): Promise<{ grant: Grant; use: "first" | "retry" | "copy"; mark: string } | null> {
      const hash = sha256(token);
      const now = Date.now();
      const [r] = await run(
        `SELECT g.id, g.user_id, g.door, g.client_name, g.scope, g.resource, t.rotated_at FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id
         WHERE t.hash = $1 AND t.kind = 'refresh' AND t.expires_at > ${at(now)} AND g.client_id = $2 AND g.revoked_at IS NULL`,
        [hash, clientId],
      );
      if (!r) return null;
      const own = randomUUID();
      await run(`UPDATE mcp_tokens SET rotated_at = ${at(now)}, rotated_by = $1 WHERE hash = $2 AND rotated_at IS NULL`, [own, hash]);
      const [t] = await run("SELECT rotated_at, rotated_by FROM mcp_tokens WHERE hash = $1", [hash]);
      if (!t) return null;
      // Right after the first use it is an app that lost the answer; later it is a copied token.
      const mark = str(t.rotated_by);
      return { grant: toGrant(r), use: mark === own ? "first" : now - num(t.rotated_at) < 60_000 ? "retry" : "copy", mark };
    },

    async grantOfToken(token: string, clientId: string): Promise<string | null> {
      const [r] = await run("SELECT g.id, g.client_id FROM mcp_tokens t JOIN mcp_grants g ON g.id = t.grant_id WHERE t.hash = $1", [sha256(token)]);
      return r && (!clientId || r.client_id === clientId) ? str(r.id) : null;
    },

    async revoke(grantId: string, reason: "user" | "app" | "reuse"): Promise<void> {
      await run(`UPDATE mcp_grants SET revoked_at = ${at(Date.now())}, revoked_reason = $1 WHERE id = $2 AND revoked_at IS NULL`, [reason, grantId]);
    },

    /** Only the person's own connection. */
    async disconnect(grantId: string, userId: string): Promise<void> {
      await run(`UPDATE mcp_grants SET revoked_at = ${at(Date.now())}, revoked_reason = 'user' WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`, [grantId, userId]);
    },

    /** Call this when an account is closed, blocked or loses its admin role. */
    async disconnectAll(userId: string): Promise<void> {
      await run(`UPDATE mcp_grants SET revoked_at = ${at(Date.now())}, revoked_reason = 'account' WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    },

    /** Connections that still work. */
    async list(userId: string): Promise<ConnectionItem[]> {
      const rows = await run(
        `SELECT g.id, g.door, g.client_name, g.redirect_host, g.scope, g.created_at, g.last_used_at FROM mcp_grants g
         WHERE g.user_id = $1 AND g.revoked_at IS NULL AND EXISTS (SELECT 1 FROM mcp_tokens t WHERE t.grant_id = g.id AND t.kind = 'refresh' AND t.rotated_at IS NULL AND t.expires_at > ${at(Date.now())})
         ORDER BY g.created_at DESC LIMIT 50`,
        [userId],
      );
      return rows.map((r) => ({
        id: str(r.id),
        door: r.door === "admin" ? "admin" : "user",
        name: str(r.client_name),
        host: str(r.redirect_host),
        scope: str(r.scope),
        createdAt: num(r.created_at),
        lastUsedAt: r.last_used_at === null ? null : num(r.last_used_at),
      }));
    },

    // ── What was done ───────────────────────────────────────────────

    async note(e: { userId: string; door: Door; app: string; tool: string; kind: Kind; ok: boolean; detail: string }): Promise<void> {
      await run(
        `INSERT INTO mcp_audit (id, at, user_id, door, client_name, tool, kind, ok, detail) VALUES ($1, ${at(Date.now())}, $2, $3, $4, $5, $6, ${e.ok ? 1 : 0}, $7)`,
        [randomUUID(), e.userId, e.door, e.app.slice(0, 120), e.tool, e.kind, e.detail.slice(0, 2000)],
      );
    },
  };
}
