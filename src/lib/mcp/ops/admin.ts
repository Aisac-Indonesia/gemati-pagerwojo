// Hanya /mcp/admin: desa, posyandu, pengguna, audit, pengaturan.

import { randomBytes } from "node:crypto";
import { and, eq, isNotNull, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import * as villages from "@/app/api/desa/route";
import * as village from "@/app/api/desa/[id]/route";
import * as villageRestore from "@/app/api/desa/[id]/restore/route";
import * as villageTrash from "@/app/api/desa/trashed/route";
import * as villageImport from "@/app/api/desa/import/route";
import * as posyandus from "@/app/api/posyandu/route";
import * as posyandu from "@/app/api/posyandu/[id]/route";
import * as posyanduRestore from "@/app/api/posyandu/[id]/restore/route";
import * as posyanduTrash from "@/app/api/posyandu/trashed/route";
import * as posyanduImport from "@/app/api/posyandu/import/route";
import * as accounts from "@/app/api/users/route";
import * as account from "@/app/api/users/[id]/route";
import * as accountRestore from "@/app/api/users/[id]/restore/route";
import * as accountActive from "@/app/api/users/[id]/toggle-active/route";
import * as accountTrash from "@/app/api/users/trashed/route";
import * as accountImport from "@/app/api/users/import/route";
import * as audit from "@/app/api/audit/route";
import * as settings from "@/app/api/settings/route";
import * as deployment from "@/app/api/superadmin/deployment/route";
import { db } from "@/db";
import { desa, posyandu as posyanduTable, users } from "@/db/schema";
import { maskEmail, maskPhone } from "@/lib/mask";
import { api, id, listQuery, op, page, paged, Refused, text } from "./common";

const search = text(100).optional();
/** Kata sandi acak yang tidak diberikan ke siapa pun: admin meresetnya di situs. */
const unusablePassword = () => randomBytes(24).toString("base64url");
const byId = (n: number) => ({ path: String(n), params: { id: String(n) } });

async function there(table: typeof desa | typeof posyanduTable, rowId: number, deleted: boolean, what: string) {
  const t = table as typeof desa;
  const [row] = await db
    .select({ id: t.id })
    .from(t)
    .where(and(eq(t.id, rowId), deleted ? isNotNull(t.deleted_at) : isNull(t.deleted_at)))
    .limit(1);
  if (!row) throw new Refused(`No such ${what}${deleted ? " in the trash" : ""}.`);
}

/** Akun yang boleh diubah lewat MCP: kader dan PPKBD. Admin hanya lewat situs. */
async function staff(userId: number, deleted = false) {
  const [u] = await db
    .select({ id: users.id, role: users.role, active: users.active, username: users.username })
    .from(users)
    .where(and(eq(users.id, userId), deleted ? isNotNull(users.deleted_at) : isNull(users.deleted_at)))
    .limit(1);
  if (!u) throw new Refused(`No such account${deleted ? " in the trash" : ""}.`);
  if (u.role === "admin") throw new Refused("Administrator accounts are managed on the site only.");
  return u;
}

async function freeUsername(username: string, except = 0) {
  const [hit] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.username, username), isNull(users.deleted_at), ne(users.id, except)))
    .limit(1);
  if (hit) throw new Refused("This username is taken.");
}

async function liveVillage(villageId: number | null | undefined) {
  if (!villageId) throw new Refused("A kader or PPKBD needs a village (list_villages).");
  await there(desa, villageId, false, "village");
}

const villageFields = {
  nama: text(120).min(1),
  kecamatan: text(120),
  kabupaten: text(120),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
};
const staffRole = z.enum(["kader", "ppkbd"]);
const userFields = {
  nama: text(150).min(1),
  username: text(100).min(3).regex(/^\S+$/, "no spaces"),
  phone: text(30).nullable(),
  email: text(150).nullable(),
};
const userBrief = (u: any) => ({
  id: u.id,
  name: u.nama,
  username: u.username,
  role: u.role,
  village: u.desa_nama,
  phone_masked: u.phone ? maskPhone(u.phone) : undefined,
  email_masked: u.email ? maskEmail(u.email) : undefined,
  active: u.active,
  toddlers: u.role === "kader" ? u.balita_count : undefined,
  visits: u.role === "kader" ? u.pendampingan_count : undefined,
  last_login: u.last_login,
});

const imported = (route: (...args: never[]) => unknown, path: string, rows: unknown[]) => api(route, { method: "POST", path, body: { rows } });

export const adminOnlyOps = [
  // ── Desa ──
  op({
    module: "desa",
    name: "list_village_statistics",
    title: "Villages with their numbers",
    about: "Every village with toddlers, kader, visits, validation, stunting risk and average weight and height.",
    kind: "read",
    run: async () => api(villages.GET, { path: "/api/desa", query: { agregat: 1 } }),
  }),
  op({
    module: "desa",
    name: "list_deleted_villages",
    title: "Deleted villages",
    about: "Villages in the trash.",
    kind: "read",
    input: { ...page },
    run: async (a) => api(villageTrash.GET, { path: "/api/desa/trashed", query: listQuery(a) }),
  }),
  op({
    module: "desa",
    name: "get_village",
    title: "Read one village",
    about: "Name, kecamatan, kabupaten and map position of one village.",
    kind: "read",
    input: { village_id: id("list_villages") },
    run: async ({ village_id }) => api(village.GET, { path: `/api/desa/${village_id}`, params: byId(village_id).params }),
  }),
  op({
    module: "desa",
    name: "create_village",
    title: "Add a village",
    about: "Adds a village. kecamatan defaults to Pagerwojo, kabupaten to Tulungagung.",
    kind: "add",
    input: { nama: villageFields.nama, kecamatan: villageFields.kecamatan.optional(), kabupaten: villageFields.kabupaten.optional(), lat: villageFields.lat.optional(), lng: villageFields.lng.optional() },
    run: async (a) => {
      const d = await api(villages.POST, { method: "POST", path: "/api/desa", body: a });
      return { created: { id: d.id, name: d.nama } };
    },
  }),
  op({
    module: "desa",
    name: "update_village",
    title: "Edit a village",
    about: "Changes only the given fields.",
    kind: "change",
    input: { village_id: id("list_villages"), nama: villageFields.nama.optional(), kecamatan: villageFields.kecamatan.optional(), kabupaten: villageFields.kabupaten.optional(), lat: villageFields.lat.optional(), lng: villageFields.lng.optional() },
    run: async ({ village_id, ...body }) => {
      await there(desa, village_id, false, "village");
      await api(village.PUT, { method: "PUT", path: `/api/desa/${village_id}`, params: byId(village_id).params, body });
      return { updated: village_id };
    },
  }),
  op({
    module: "desa",
    name: "delete_village",
    title: "Move a village to the trash",
    about: "Moves a village to the trash. Its toddlers, posyandu and accounts stay and keep pointing to it.",
    kind: "delete",
    input: { village_id: id("list_villages") },
    run: async ({ village_id }) => {
      await there(desa, village_id, false, "village");
      await api(village.DELETE, { method: "DELETE", path: `/api/desa/${village_id}`, params: byId(village_id).params });
      return { deleted: village_id };
    },
  }),
  op({
    module: "desa",
    name: "restore_village",
    title: "Restore a village",
    about: "Brings a village back from the trash.",
    kind: "change",
    input: { village_id: id("list_deleted_villages") },
    run: async ({ village_id }) => {
      await there(desa, village_id, true, "village");
      await api(villageRestore.PATCH, { method: "PATCH", path: `/api/desa/${village_id}/restore`, params: byId(village_id).params });
      return { restored: village_id };
    },
  }),
  op({
    module: "desa",
    name: "import_villages",
    title: "Import villages",
    about: "Adds up to 200 villages at once.",
    kind: "add",
    input: { rows: z.array(z.object({ nama: villageFields.nama, kecamatan: villageFields.kecamatan.optional(), kabupaten: villageFields.kabupaten.optional() }).strict()).min(1).max(200) },
    run: async ({ rows }) => imported(villageImport.POST, "/api/desa/import", rows),
  }),

  // ── Posyandu ──
  op({
    module: "posyandu",
    name: "list_posyandu",
    title: "List posyandu",
    about: "Posyandu with their village, newest first.",
    kind: "read",
    input: { ...page, search },
    run: async (a) => paged(await api(posyandus.GET, { path: "/api/posyandu", query: listQuery(a, a.search) }), (p) => ({ id: p.id, name: p.nama, village_id: p.desa_id, village: p.desa_nama })),
  }),
  op({
    module: "posyandu",
    name: "list_deleted_posyandu",
    title: "Deleted posyandu",
    about: "Posyandu in the trash.",
    kind: "read",
    input: { ...page },
    run: async (a) => paged(await api(posyanduTrash.GET, { path: "/api/posyandu/trashed", query: listQuery(a) }), (p) => ({ id: p.id, name: p.nama, village: p.desa_nama })),
  }),
  op({
    module: "posyandu",
    name: "get_posyandu",
    title: "Read one posyandu",
    about: "Name and village of one posyandu.",
    kind: "read",
    input: { posyandu_id: id("list_posyandu") },
    run: async ({ posyandu_id }) => api(posyandu.GET, { path: `/api/posyandu/${posyandu_id}`, params: byId(posyandu_id).params }),
  }),
  op({
    module: "posyandu",
    name: "create_posyandu",
    title: "Add a posyandu",
    about: "Adds a posyandu to a village.",
    kind: "add",
    input: { nama: text(120).min(1), village_id: id("list_villages") },
    run: async (a) => {
      const p = await api(posyandus.POST, { method: "POST", path: "/api/posyandu", body: { nama: a.nama, desa_id: a.village_id } });
      return { created: { id: p.id, name: p.nama } };
    },
  }),
  op({
    module: "posyandu",
    name: "update_posyandu",
    title: "Edit a posyandu",
    about: "Changes the name or the village of a posyandu.",
    kind: "change",
    input: { posyandu_id: id("list_posyandu"), nama: text(120).min(1).optional(), village_id: id("list_villages").optional() },
    run: async (a) => {
      await there(posyanduTable, a.posyandu_id, false, "posyandu");
      await api(posyandu.PUT, { method: "PUT", path: `/api/posyandu/${a.posyandu_id}`, params: byId(a.posyandu_id).params, body: { nama: a.nama, desa_id: a.village_id } });
      return { updated: a.posyandu_id };
    },
  }),
  op({
    module: "posyandu",
    name: "delete_posyandu",
    title: "Move a posyandu to the trash",
    about: "Moves a posyandu to the trash. Toddlers keep pointing to it.",
    kind: "delete",
    input: { posyandu_id: id("list_posyandu") },
    run: async ({ posyandu_id }) => {
      await there(posyanduTable, posyandu_id, false, "posyandu");
      await api(posyandu.DELETE, { method: "DELETE", path: `/api/posyandu/${posyandu_id}`, params: byId(posyandu_id).params });
      return { deleted: posyandu_id };
    },
  }),
  op({
    module: "posyandu",
    name: "restore_posyandu",
    title: "Restore a posyandu",
    about: "Brings a posyandu back from the trash.",
    kind: "change",
    input: { posyandu_id: id("list_deleted_posyandu") },
    run: async ({ posyandu_id }) => {
      await there(posyanduTable, posyandu_id, true, "posyandu");
      await api(posyanduRestore.PATCH, { method: "PATCH", path: `/api/posyandu/${posyandu_id}/restore`, params: byId(posyandu_id).params });
      return { restored: posyandu_id };
    },
  }),
  op({
    module: "posyandu",
    name: "import_posyandu",
    title: "Import posyandu",
    about: "Adds up to 200 posyandu at once; desa is the village name.",
    kind: "add",
    input: { rows: z.array(z.object({ nama: text(120).min(1), desa: text(120).min(1) }).strict()).min(1).max(200) },
    run: async ({ rows }) => imported(posyanduImport.POST, "/api/posyandu/import", rows),
  }),

  // ── Pengguna ──
  op({
    module: "pengguna",
    name: "list_users",
    title: "List accounts",
    pinned: true,
    about: "Accounts with role (admin, ppkbd, kader), village and, for kader, how many toddlers and visits they have. Phone and e-mail are masked.",
    kind: "read",
    input: { ...page, role: z.enum(["admin", "ppkbd", "kader"]).optional(), private_search: search },
    run: async (a) => paged(await api(accounts.GET, { path: "/api/users", query: { ...listQuery(a, a.private_search), role: a.role } }), userBrief),
  }),
  op({
    module: "pengguna",
    name: "list_deleted_users",
    title: "Deleted accounts",
    about: "Accounts in the trash.",
    kind: "read",
    input: { ...page },
    run: async (a) => paged(await api(accountTrash.GET, { path: "/api/users/trashed", query: listQuery(a) }), userBrief),
  }),
  op({
    module: "pengguna",
    name: "get_user",
    title: "Read one account",
    about: "One account with its full phone number and e-mail.",
    kind: "read",
    input: { user_id: id("list_users") },
    run: async ({ user_id }) => {
      const u = await api(account.GET, { path: `/api/users/${user_id}`, params: byId(user_id).params });
      return { id: u.id, name: u.nama, username: u.username, role: u.role, village_id: u.desa_id, phone: u.phone, email: u.email, active: u.active, last_login: u.last_login, deleted_at: u.deleted_at };
    },
  }),
  op({
    module: "pengguna",
    name: "create_user",
    title: "Add a kader or PPKBD",
    about: "Creates an account with a random password that nobody sees: before the person can sign in, the admin uses Reset Password on the site. Administrator accounts are made on the site.",
    kind: "add",
    input: { role: staffRole, village_id: id("list_villages"), private_user: z.object({ ...userFields, phone: userFields.phone.optional(), email: userFields.email.optional() }).strict() },
    run: async (a) => {
      await liveVillage(a.village_id);
      await freeUsername(a.private_user.username);
      const u = await api(accounts.POST, { method: "POST", path: "/api/users", body: { ...a.private_user, role: a.role, desa_id: a.village_id, password: unusablePassword() } });
      return { created: { id: u.id, name: u.nama }, note: "Reset the password on the site before the first sign-in." };
    },
  }),
  op({
    module: "pengguna",
    name: "update_user",
    title: "Edit a kader or PPKBD",
    about: "Changes only the given fields of a kader or PPKBD account. Passwords and administrator accounts are handled on the site.",
    kind: "change",
    input: { user_id: id("list_users"), role: staffRole.optional(), village_id: id("list_villages").optional(), private_user: z.object(userFields).strict().partial().optional() },
    run: async (a) => {
      await staff(a.user_id);
      if (a.village_id !== undefined) await liveVillage(a.village_id);
      if (a.private_user?.username) await freeUsername(a.private_user.username, a.user_id);
      // Route meneruskan isi body apa adanya: hanya kolom di bawah ini.
      await api(account.PUT, { method: "PUT", path: `/api/users/${a.user_id}`, params: byId(a.user_id).params, body: { ...a.private_user, role: a.role, desa_id: a.village_id } });
      return { updated: a.user_id };
    },
  }),
  op({
    module: "pengguna",
    name: "set_user_active",
    title: "Enable or disable an account",
    about: "A disabled kader or PPKBD can no longer sign in, and their AI connections stop at once.",
    kind: "change",
    input: { user_id: id("list_users"), active: z.boolean() },
    run: async (a) => {
      const u = await staff(a.user_id);
      if (u.active !== a.active) await api(accountActive.PATCH, { method: "PATCH", path: `/api/users/${a.user_id}/toggle-active`, params: byId(a.user_id).params });
      return { id: a.user_id, active: a.active };
    },
  }),
  op({
    module: "pengguna",
    name: "delete_user",
    title: "Move an account to the trash",
    about: "Moves a kader or PPKBD account to the trash. Their records stay.",
    kind: "delete",
    input: { user_id: id("list_users") },
    run: async ({ user_id }) => {
      await staff(user_id);
      await api(account.DELETE, { method: "DELETE", path: `/api/users/${user_id}`, params: byId(user_id).params });
      return { deleted: user_id };
    },
  }),
  op({
    module: "pengguna",
    name: "restore_user",
    title: "Restore an account",
    about: "Brings a kader or PPKBD account back from the trash.",
    kind: "change",
    input: { user_id: id("list_deleted_users") },
    run: async ({ user_id }) => {
      await staff(user_id, true);
      await api(accountRestore.PATCH, { method: "PATCH", path: `/api/users/${user_id}/restore`, params: byId(user_id).params });
      return { restored: user_id };
    },
  }),
  op({
    module: "pengguna",
    name: "import_users",
    title: "Import kader and PPKBD",
    about: "Adds up to 100 kader or PPKBD accounts; desa is the village name. Each gets a random password nobody sees: reset it on the site.",
    kind: "add",
    input: { private_rows: z.array(z.object({ nama: userFields.nama, username: userFields.username, role: staffRole, desa: text(120).min(1), phone: text(30).optional(), email: text(150).optional() }).strict()).min(1).max(100) },
    run: async (a) => imported(accountImport.POST, "/api/users/import", a.private_rows.map((r) => ({ ...r, password: unusablePassword() }))),
  }),

  // ── Audit, pengaturan ──
  op({
    module: "audit",
    name: "list_audit_log",
    title: "Activity log",
    about: "Who did what on the site, newest first, with counts.",
    kind: "read",
    input: { ...page, action: text(50).optional().describe("Exact aksi, e.g. Login, Tambah Data, Validasi Data"), role: z.enum(["admin", "ppkbd", "kader"]).optional(), search },
    run: async (a) => {
      const res = await api(audit.GET, { path: "/api/audit", query: { ...listQuery(a, a.search), aksi: a.action, role: a.role } });
      return { counts: res.counts, ...paged(res, (l) => ({ at: l.created_at, user: l.user_nama, role: l.user_role, action: l.aksi, module: l.modul, detail: l.detail, ip: l.ip_address })) };
    },
  }),
  op({
    module: "pengaturan",
    name: "get_settings",
    title: "Application settings",
    about: "Name of the application, region, session and login limits and switches. (A first call creates the default row.)",
    kind: "read",
    run: async () => api(settings.GET, { path: "/api/settings" }),
  }),
  op({
    module: "pengaturan",
    name: "update_settings",
    title: "Change the settings",
    about: "Changes only the given settings. They are stored as the settings page does.",
    kind: "change",
    input: {
      nama_aplikasi: text(200).min(1).optional(),
      kecamatan: text(120).min(1).optional(),
      kabupaten: text(120).min(1).optional(),
      provinsi: text(120).min(1).optional(),
      session_timeout: z.number().int().min(1).max(1440).optional(),
      batas_login: z.number().int().min(1).max(100).optional(),
      mode_maintenance: z.boolean().optional(),
      notif_email: z.boolean().optional(),
      notif_push: z.boolean().optional(),
      backup_otomatis: z.boolean().optional(),
    },
    run: async (a) => api(settings.PUT, { method: "PUT", path: "/api/settings", body: a }),
  }),
  op({
    module: "pengaturan",
    name: "get_deployment",
    title: "Deployment in use",
    about: "Which database engine and deployment target are active. Connections are changed on the site.",
    kind: "read",
    run: async () => api(deployment.GET, { path: "/api/superadmin/deployment" }),
  }),
];
