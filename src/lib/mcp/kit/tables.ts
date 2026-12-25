// The five tables of the kit. Nothing else in the database is touched.
//
//   mcp_clients  AI apps, as they registered themselves
//   mcp_codes    one-time values (10 minutes at most), only as SHA-256
//   mcp_grants   one row per connection a person allowed; revoked_at cuts it off at once
//   mcp_tokens   access and refresh tokens, only as SHA-256
//   mcp_audit    every change made through MCP, and everything done as administrator
//
// Every time is in epoch milliseconds.

import type { Dialect } from "./store";

const TABLES: readonly { name: string; columns: string; indexes: readonly string[] }[] = [
  {
    name: "mcp_clients",
    columns: `client_id varchar(100) PRIMARY KEY,
  name varchar(120) NOT NULL,
  redirect_uris text NOT NULL,
  created_at bigint NOT NULL,
  last_used_at bigint`,
    indexes: [],
  },
  {
    name: "mcp_codes",
    columns: `hash varchar(64) PRIMARY KEY,
  kind varchar(4) NOT NULL,
  user_id varchar(191) NOT NULL,
  request text NOT NULL,
  expires_at bigint NOT NULL,
  used_at bigint,
  used_by varchar(36)`,
    indexes: [],
  },
  {
    name: "mcp_grants",
    columns: `id varchar(36) PRIMARY KEY,
  user_id varchar(191) NOT NULL,
  door varchar(8) NOT NULL,
  client_id varchar(100) NOT NULL,
  client_name varchar(120) NOT NULL,
  redirect_host varchar(255) NOT NULL,
  scope varchar(120) NOT NULL,
  resource varchar(500) NOT NULL,
  created_at bigint NOT NULL,
  last_used_at bigint,
  revoked_at bigint,
  revoked_reason varchar(20)`,
    indexes: ["user_id"],
  },
  {
    name: "mcp_tokens",
    columns: `hash varchar(64) PRIMARY KEY,
  grant_id varchar(36) NOT NULL,
  kind varchar(8) NOT NULL,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  rotated_at bigint,
  rotated_by varchar(36)`,
    indexes: ["grant_id"],
  },
  {
    name: "mcp_audit",
    columns: `id varchar(36) PRIMARY KEY,
  at bigint NOT NULL,
  user_id varchar(191) NOT NULL,
  door varchar(8) NOT NULL,
  client_name varchar(120) NOT NULL,
  tool varchar(64) NOT NULL,
  kind varchar(8) NOT NULL,
  ok smallint NOT NULL,
  detail text NOT NULL`,
    indexes: ["at", "user_id"],
  },
];

export const TABLE_NAMES = TABLES.map((t) => t.name);

/** Statements that create what is missing. Safe to run again. */
export function createTables(dialect: Dialect): string[] {
  return TABLES.flatMap(({ name, columns, indexes }) => {
    if (dialect === "mysql") return [`CREATE TABLE IF NOT EXISTS ${name} (\n  ${columns}${indexes.map((c) => `,\n  INDEX ${name}_${c}_idx (${c})`).join("")}\n) DEFAULT CHARSET = utf8mb4`];
    return [
      `CREATE TABLE IF NOT EXISTS ${name} (\n  ${columns}\n)`,
      ...indexes.map((c) => `CREATE INDEX IF NOT EXISTS ${name}_${c}_idx ON ${name} (${c})`),
      // On Supabase the public schema is open to the browser: only the owner of the table, this app, may in.
      ...(dialect === "pg" ? [`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`] : []),
    ];
  });
}
