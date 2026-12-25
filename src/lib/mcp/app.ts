// Server MCP GEMATI: /mcp untuk kader dan PPKBD, /mcp/admin untuk Admin
// Kecamatan. Protokol dan sign-in ada di ./kit; berkas ini menentukan siapa
// orangnya, ./ops menentukan apa yang boleh dikerjakan AI untuknya.

import { and, eq, isNull } from "drizzle-orm";
import { db, engine } from "@/db";
import { desa, ROLES, users } from "@/db/schema";
import type { Role } from "@/lib/menu";
import { getSession } from "@/lib/session";
import { act, createMcp } from "./kit";
import { modules } from "./modules";
import { adminOps, userOps } from "./ops";
import { onDoor, type Me } from "./person";
import { mcpSql } from "./sql";

/** Dibaca ulang setiap permintaan: akun yang dihapus atau dinonaktifkan langsung putus. */
export async function loadPerson(id: string): Promise<Me | null> {
  const uid = Number(id);
  if (!Number.isSafeInteger(uid) || uid <= 0) return null;
  const [u] = await db
    .select({ id: users.id, username: users.username, nama: users.nama, email: users.email, role: users.role, desa_id: users.desa_id, active: users.active })
    .from(users)
    .where(and(eq(users.id, uid), isNull(users.deleted_at)))
    .limit(1);
  if (!u || !u.active || !ROLES.includes(u.role as Role)) return null;
  const [d] = u.desa_id ? await db.select({ nama: desa.nama }).from(desa).where(eq(desa.id, u.desa_id)).limit(1) : [];
  return {
    id: String(u.id),
    uid: u.id,
    username: u.username,
    name: u.nama,
    email: u.email,
    role: u.role as Role,
    isAdmin: u.role === "admin",
    desa_id: u.desa_id,
    desa_nama: d?.nama ?? null,
  };
}

export const mcp = createMcp<Me>({
  key: "gemati",
  name: "GEMATI Pagerwojo",
  lang: "id",
  accent: "#2e7d32",
  homeUrl: "/dashboard",
  instructions: {
    user: `GEMATI Pagerwojo records the egg-eating assistance programme against stunting in Kecamatan Pagerwojo (Tulungagung).
Words: balita (toddler), pendampingan (one daily visit: did the child eat egg), pengukuran (weight and height), kader (visits their own families), PPKBD (validates the records of one village), desa, posyandu, GENTING (foster-parent aid for stunting).
A kader sees and edits only their own families; a PPKBD sees and validates only their own village. validasi_status is menunggu, disetujui or ditolak.
These are health data of children: fetch only what the task needs, and never guess a NIK, a date or a measurement.
Dates are YYYY-MM-DD, weight in kg, height in cm.`,
    admin: `The administration of GEMATI Pagerwojo (Admin Kecamatan): all villages, posyandu, accounts, toddlers, visits, measurements, settings and the activity log.
Words: balita (toddler), pendampingan (daily egg visit), pengukuran (weight and height), kader, PPKBD, GENTING (foster-parent aid).
These are health data of children: fetch only what the task needs, and never guess a NIK, a date or a measurement.
Dates are YYYY-MM-DD, weight in kg, height in cm.`,
  },
  modules,
  ops: { user: userOps, admin: adminOps },

  sql: mcpSql,
  dialect: engine === "mysql" ? "mysql" : "pg",
  // Isi input yang namanya diawali private_ (NIK, nama, data kesehatan) tidak masuk mcp_audit.
  secretKeys: /^private_/,
  sessionPersonId: async () => {
    const s = await getSession();
    return s ? String(s.id) : null;
  },
  loadPerson,
  loginUrl: (returnTo) => `/login?next=${encodeURIComponent(returnTo)}`,
  act: (person, work, door) => act(onDoor(person, door), work),
});
