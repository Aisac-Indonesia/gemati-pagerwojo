// Yang dipakai semua modul: siapa yang bertanya, memanggil route aplikasi, dan
// batas "milik siapa" untuk catatan yang route-nya tidak memeriksa sendiri.

import { and, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { balita, pendampingan, pengukuran } from "@/db/schema";
import { callRoute, type Call } from "../kit/next";
import { defineOp, Refused, type Ctx, type Door } from "../kit/types";
import { onDoor, type Me } from "../person";

export const op = defineOp<Me>();
export { Refused };
export type { Door, Ctx };

/** Orangnya seperti yang berlaku di pintu ini. */
export const who = (c: Ctx<Me>): Me => onDoor(c.person, c.door);

/** Panggil route handler situs sebagai orang itu dan ambil isi `data`. */
export async function api<T = any>(handler: (...args: never[]) => unknown, call: Call): Promise<T> {
  const res = (await callRoute(handler, call)) as { data?: T; message?: string };
  return res.data as T;
}

export const id = (from: string) => z.number().int().positive().describe(`Id, from ${from}`);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(s)), "not a date");
export const text = (max: number) => z.string().trim().max(max);
export const page = {
  page: z.number().int().min(1).max(10_000).default(1),
  page_size: z.number().int().min(1).max(50).default(20),
};
export const listQuery = (a: { page: number; page_size: number }, search?: string) => ({ page: a.page, pageSize: a.page_size, search });
export const paged = <R>(res: { total: number; page: number; pageSize: number; data: any[] }, row: (r: any) => R) => ({
  total: res.total,
  page: res.page,
  page_size: res.pageSize,
  rows: res.data.map(row),
});

/** Balita yang boleh dilihat orang ini di situs (sama dengan scoping modules/balita). */
export function childScope(me: Me): SQL | undefined {
  if (me.role === "admin") return undefined;
  if (me.role === "kader") return eq(balita.kader_id, me.uid);
  if (!me.desa_id) throw new Refused("This account has no village yet. The administrator sets it on the site.");
  return eq(balita.desa_id, me.desa_id);
}

/** Baris balita milik orang ini; `deleted` = yang ada di Sampah. */
export async function ownChild(me: Me, childId: number, deleted = false) {
  const [row] = await db
    .select()
    .from(balita)
    .where(and(eq(balita.id, childId), deleted ? isNotNull(balita.deleted_at) : isNull(balita.deleted_at), childScope(me)))
    .limit(1);
  if (!row) throw new Refused(deleted ? "No such toddler in the trash for this account." : "No such toddler for this account. Use list_children.");
  return row;
}

export const RECORDS = { pendampingan, pengukuran } as const;

/** Kunjungan/pengukuran yang boleh: kader miliknya, PPKBD dari balita desanya, admin semua. */
export async function ownRecord(me: Me, kind: keyof typeof RECORDS, recordId: number, deleted = false) {
  const t = RECORDS[kind] as typeof pendampingan;
  const scope =
    me.role === "admin"
      ? undefined
      : me.role === "kader"
        ? eq(t.kader_id, me.uid)
        : inArray(t.balita_id, db.select({ id: balita.id }).from(balita).where(and(childScope(me), isNull(balita.deleted_at))));
  const [row] = await db
    .select()
    .from(t)
    .where(and(eq(t.id, recordId), deleted ? isNotNull(t.deleted_at) : isNull(t.deleted_at), scope))
    .limit(1);
  if (!row) throw new Refused(deleted ? "No such record in the trash for this account." : `No such record for this account. Use ${kind === "pendampingan" ? "list_visits" : "list_measurements"}.`);
  return row;
}

export const kaderOnly = (door: Door) => (door === "user" ? (p: Me) => p.role === "kader" : undefined);
export const ppkbdOnly = (door: Door) => (door === "user" ? (p: Me) => p.role === "ppkbd" : undefined);
