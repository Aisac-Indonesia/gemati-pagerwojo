// MCP kit — the part that is the same in every project. What belongs to this
// app (who may in, which tools) stands one folder up, in app.ts and the ops.

import type { z } from "zod";
import type { Sql, Dialect } from "./store";

/** Two servers: /mcp for everyone with an account, /mcp/admin for administrators. */
export type Door = "user" | "admin";

/** What a tool does to the data. Everything but `read` needs permission to write. */
export type Kind = "read" | "add" | "change" | "delete";

/** The connected person, read again from the database at every request. */
export interface Person {
  id: string;
  name: string;
  email: string | null;
  /** The role as the app calls it. */
  role: string;
  /** May use /mcp/admin. */
  isAdmin: boolean;
}

export interface Ctx<P extends Person = Person> {
  person: P;
  door: Door;
  /** https://example.id, no slash at the end. */
  origin: string;
  /** Name of the connected AI app, for logs: "Claude". */
  app: string;
}

/** One thing an AI can do. Name and text are written for an AI that has never seen the app. */
export interface Op<P extends Person = Person> {
  module: string;
  name: string;
  title: string;
  about: string;
  kind: Kind;
  input: z.ZodRawShape;
  /** Leave the tool out for people whose role cannot use it anyway. */
  may?: (person: P) => boolean;
  /** Stays a tool of its own when there are too many to list them all. */
  pinned?: boolean;
  run: (args: never, ctx: Ctx<P>) => Promise<unknown>;
}

type OpInput<P extends Person, S extends z.ZodRawShape> = Omit<Op<P>, "input" | "run"> & {
  input?: S;
  run: (args: z.infer<z.ZodObject<S>>, ctx: Ctx<P>) => Promise<unknown>;
};

/** `const op = defineOp<Me>()` gives every tool typed arguments. */
export const defineOp =
  <P extends Person>() =>
  <S extends z.ZodRawShape>(o: OpInput<P, S>): Op<P> => ({ ...o, input: o.input ?? {} }) as unknown as Op<P>;

/** Something the AI can put right itself, in words meant for it. Any other error stays in the log. */
export class Refused extends Error {}

export interface Module {
  key: string;
  title: string;
  about: string;
}

export interface McpApp<P extends Person = Person> {
  /** Machine name: "catatan-kajian". */
  key: string;
  /** The name people know. */
  name: string;
  version?: string;
  /** Language of the consent page. */
  lang?: "id" | "en";
  /** #rrggbb, for the button of the consent page. */
  accent?: string;
  /** What an AI has to know before it starts, per server. */
  instructions: Record<Door, string>;
  modules: readonly Module[];
  ops: Record<Door, readonly Op<P>[]>;

  /** Null when the project has no database: then nobody can sign in, see `open` and `adminToken`. */
  sql: Sql | null;
  dialect?: Dialect;
  /** False: never create the mcp_* tables here, because the project only changes its database with migrations. */
  createTables?: boolean;

  /** Id of the person signed in to the site on this request (its own cookie or token), or null. */
  sessionPersonId(req: Request): Promise<string | null>;
  /** The person as they are now. Null when the account is closed, blocked or gone. */
  loadPerson(id: string): Promise<P | null>;
  /** Where to sign in, and come back to `returnTo` afterwards. Null: show a page that explains it. */
  loginUrl(returnTo: string, origin: string): string | null;

  /** Tokens people already have in this app (API keys). */
  apiToken?(token: string, door: Door): Promise<{ personId: string; canWrite: boolean; app: string } | null>;
  /** /mcp also takes the site's own session cookie, for a desktop app that signs in like a browser. */
  cookieOnUserDoor?: boolean;
  /** No accounts here: anybody may use /mcp, and `ops.user` only reads public things. */
  open?: P;
  /** Without accounts: the secret that opens /mcp/admin (at least 32 characters). */
  adminToken?: { value: string | undefined; person: P };

  /**
   * Run a tool as this person, so the app's own permission checks see them.
   * On the user door nobody is an administrator: give `person` a lower role there
   * when the app lets an admin into other people's records.
   */
  act?<T>(person: P, work: () => Promise<T>, door: Door): Promise<T>;

  /** Where "Back" on the connections page leads. */
  homeUrl?: string;
  /** The site stands under a path: "/api" makes it /api/mcp. */
  base?: string;
  /** The consent page is part of a separate front end, which calls this server as JSON. */
  consentUrl?: string;
  /** Names of fields that must never reach an AI, beyond the ones `clean.ts` knows. */
  secretKeys?: RegExp;
  /** Names of fields that only sound like a secret: /^licenseKey$/ in a licence shop. */
  openKeys?: RegExp;
  /** Up to this many tools are listed one by one, above it they are grouped. Default 45. */
  listUpTo?: number;
}
