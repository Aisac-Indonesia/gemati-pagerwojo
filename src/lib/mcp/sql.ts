// Menjalankan SQL milik kit lewat koneksi database aplikasi (Neon, PostgreSQL
// atau MySQL), jadi tidak ada koneksi kedua.

import { sql, type SQL } from "drizzle-orm";
import { db, engine } from "@/db";

export async function mcpSql(text: string, values: unknown[]): Promise<Record<string, unknown>[]> {
  let next = 0;
  // $1… (Postgres) atau ? (MySQL) menjadi parameter driver, sisanya teks tetap.
  const chunks: SQL[] = text.split(/(\$\d+|\?)/).map((part) => {
    if (part === "?") return sql`${values[next++]}`;
    if (/^\$\d+$/.test(part)) return sql`${values[Number(part.slice(1)) - 1]}`;
    return sql.raw(part);
  });
  const res: any = await (db as any).execute(sql.join(chunks, sql.raw("")));
  if (engine === "mysql") return Array.isArray(res[0]) ? res[0] : [];
  return res.rows ?? [];
}
