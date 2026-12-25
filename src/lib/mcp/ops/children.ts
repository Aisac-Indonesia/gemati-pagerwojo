// Data Balita.

import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import * as list from "@/app/api/balita/route";
import * as one from "@/app/api/balita/[id]/route";
import * as restore from "@/app/api/balita/[id]/restore/route";
import * as trashed from "@/app/api/balita/trashed/route";
import * as options from "@/app/api/balita/posyandu/route";
import * as imports from "@/app/api/balita/import/route";
import * as villages from "@/app/api/desa/route";
import { db } from "@/db";
import { balita, posyandu } from "@/db/schema";
import { blindIndex } from "@/lib/crypto";
import { maskNik, maskPhone } from "@/lib/mask";
import { api, childScope, day, id, kaderOnly, listQuery, op, ownChild, page, paged, Refused, text, who, type Door } from "./common";
import type { Me } from "../person";

const brief = (b: any) => ({
  id: b.id,
  name: b.nama,
  sex: b.jenis_kelamin,
  birth_date: b.tanggal_lahir,
  age: b.umur,
  mother: b.nama_ibu,
  nik_masked: maskNik(b.nik),
  phone_masked: b.no_hp ? maskPhone(b.no_hp) : undefined,
  village: b.desa_nama,
  posyandu: b.posyandu_nama,
  kader: b.kader_nama,
  status: b.status,
  validasi_status: b.validasi_status,
});

const fields = {
  nik: text(20).regex(/^\d{6,20}$/, "digits only"),
  nama: text(150).min(1),
  jenis_kelamin: z.enum(["L", "P"]),
  tempat_lahir: text(120).nullable(),
  tanggal_lahir: day,
  nama_ayah: text(150).nullable(),
  nama_ibu: text(150).min(1),
  no_hp: text(20).nullable(),
  alamat: text(500).nullable(),
  rt: text(10).nullable(),
  rw: text(10).nullable(),
  dusun: text(120).nullable(),
};
const optional = <S extends z.ZodRawShape>(shape: S) => z.object(shape).strict().partial();

/** Kader dan PPKBD hanya bekerja di desanya sendiri; posyandu harus dari desa balita. */
async function checkPlace(me: Me, desaId: number, posyanduId: number | null | undefined) {
  if (me.role !== "admin" && desaId !== me.desa_id) throw new Refused("A kader or PPKBD can only keep toddlers in their own village.");
  if (!posyanduId) return;
  const [p] = await db
    .select({ id: posyandu.id })
    .from(posyandu)
    .where(and(eq(posyandu.id, posyanduId), eq(posyandu.desa_id, desaId), isNull(posyandu.deleted_at)))
    .limit(1);
  if (!p) throw new Refused("This posyandu is not in the toddler's village. Use list_posyandu_options.");
}

/** Sama dengan import: NIK tidak boleh dobel, dilihat dari catatan yang boleh dilihat orang ini. */
async function checkNik(me: Me, nik: string, except?: number) {
  const [hit] = await db
    .select({ id: balita.id })
    .from(balita)
    .where(and(eq(balita.nik_hash, blindIndex(nik)!), isNull(balita.deleted_at), except ? ne(balita.id, except) : undefined, childScope(me)))
    .limit(1);
  if (hit) throw new Refused(`A toddler with this NIK already exists: id ${hit.id}.`);
}

export function childOps(door: Door) {
  return [
    op({
      module: "balita",
      name: "list_children",
      title: "List toddlers",
      pinned: true,
      about: "Toddlers this account sees (kader: own families; PPKBD: own village; admin: all), newest first. NIK and phone are masked.",
      kind: "read",
      input: { ...page, private_search: text(100).optional().describe("Part of the child's or mother's name, or the complete NIK") },
      run: async (a) => paged(await api(list.GET, { path: "/api/balita", query: listQuery(a, a.private_search) }), brief),
    }),
    op({
      module: "balita",
      name: "list_deleted_children",
      title: "Toddlers in the trash",
      about: "Deleted toddlers that can be restored with restore_child.",
      kind: "read",
      input: { ...page },
      run: async (a) => paged(await api(trashed.GET, { path: "/api/balita/trashed", query: listQuery(a) }), brief),
    }),
    op({
      module: "balita",
      name: "get_child",
      title: "Read one toddler",
      pinned: true,
      about: "One toddler: identity, parents, address, village, posyandu, kader, and counts of visits and measurements. NIK and phone are masked unless show_full_numbers is true; ask for them only when the user needs the full number. Photos are not sent.",
      kind: "read",
      input: { child_id: id("list_children"), show_full_numbers: z.boolean().optional() },
      run: async ({ child_id, show_full_numbers }, c) => {
        await ownChild(who(c), child_id);
        const b = await api(one.GET, { path: `/api/balita/${child_id}`, params: { id: String(child_id) } });
        return {
          ...brief(b),
          nik: show_full_numbers ? b.nik : undefined,
          phone: show_full_numbers ? b.no_hp : undefined,
          birth_place: b.tempat_lahir,
          father: b.nama_ayah,
          address: b.alamat,
          rt: b.rt,
          rw: b.rw,
          dusun: b.dusun,
          village_id: b.desa_id,
          posyandu_id: b.posyandu_id,
          has_photo: !!b.foto,
          summary: b.ringkasan,
          url: `${c.origin}/balita/${b.id}`,
        };
      },
    }),
    op({
      module: "balita",
      name: "list_villages",
      title: "List villages",
      about: "Id and name of every village (desa).",
      kind: "read",
      run: async () => api(villages.GET, { path: "/api/desa" }),
    }),
    op({
      module: "balita",
      name: "list_posyandu_options",
      title: "Posyandu of a village",
      about: "Id and name of the posyandu of one village, for the forms of a toddler.",
      kind: "read",
      input: { village_id: id("list_villages") },
      run: async ({ village_id }) => api(options.GET, { path: "/api/balita/posyandu", query: { desa_id: village_id } }),
    }),
    op({
      module: "balita",
      name: "create_child",
      title: "Add a toddler",
      pinned: true,
      about: "Registers a toddler (status aktif, validasi menunggu). A kader becomes its kader and uses their own village. A toddler added by an admin has no kader. Never invent a NIK or a birth date.",
      kind: "add",
      may: kaderOnly(door),
      input: {
        village_id: id("list_villages"),
        posyandu_id: id("list_posyandu_options").optional(),
        private_child: optional(fields).required({ nik: true, nama: true, jenis_kelamin: true, tanggal_lahir: true, nama_ibu: true }),
      },
      run: async (a, c) => {
        const me = who(c);
        if (me.role === "ppkbd") throw new Refused("A PPKBD does not add toddlers one by one. The kader does.");
        await checkPlace(me, a.village_id, a.posyandu_id);
        await checkNik(me, a.private_child.nik!);
        const b = await api(list.POST, { method: "POST", path: "/api/balita", body: { ...a.private_child, desa_id: a.village_id, posyandu_id: a.posyandu_id ?? null } });
        return { created: { id: b.id, name: b.nama } };
      },
    }),
    op({
      module: "balita",
      name: "update_child",
      title: "Edit a toddler",
      about: "Changes only the given fields. status is aktif or nonaktif. Only an admin can move a toddler to another village.",
      kind: "change",
      input: {
        child_id: id("list_children"),
        status: z.enum(["aktif", "nonaktif"]).optional(),
        village_id: id("list_villages").optional(),
        posyandu_id: id("list_posyandu_options").nullable().optional(),
        private_child: optional(fields).optional(),
      },
      run: async (a, c) => {
        const me = who(c);
        const b = await ownChild(me, a.child_id);
        const village = a.village_id ?? b.desa_id;
        if (a.village_id !== undefined || a.posyandu_id !== undefined) {
          if (a.village_id !== undefined && a.village_id !== b.desa_id && me.role !== "admin") throw new Refused("Only an admin moves a toddler to another village.");
          // Posyandu lama ikut dicek hanya kalau desanya berubah.
          const posy = a.posyandu_id !== undefined ? a.posyandu_id : village !== b.desa_id ? b.posyandu_id : null;
          if (posy) await checkPlace({ ...me, desa_id: village }, village, posy);
        }
        if (a.private_child?.nik) await checkNik(me, a.private_child.nik, b.id);
        const body = { ...a.private_child, status: a.status, desa_id: a.village_id, posyandu_id: a.posyandu_id };
        await api(one.PUT, { method: "PUT", path: `/api/balita/${b.id}`, params: { id: String(b.id) }, body });
        return { updated: b.id };
      },
    }),
    op({
      module: "balita",
      name: "delete_child",
      title: "Move a toddler to the trash",
      about: "Moves one toddler to the trash (restore_child brings it back). Its visits and measurements stay.",
      kind: "delete",
      input: { child_id: id("list_children") },
      run: async ({ child_id }, c) => {
        await ownChild(who(c), child_id);
        await api(one.DELETE, { method: "DELETE", path: `/api/balita/${child_id}`, params: { id: String(child_id) } });
        return { deleted: child_id };
      },
    }),
    op({
      module: "balita",
      name: "restore_child",
      title: "Restore a toddler",
      about: "Brings a toddler back from the trash. Refused when its NIK is registered again meanwhile.",
      kind: "change",
      input: { child_id: id("list_deleted_children") },
      run: async ({ child_id }, c) => {
        await ownChild(who(c), child_id, true);
        await api(restore.PATCH, { method: "PATCH", path: `/api/balita/${child_id}/restore`, params: { id: String(child_id) } });
        return { restored: child_id };
      },
    }),
    op({
      module: "balita",
      name: "import_children",
      title: "Import toddlers",
      about: "Adds up to 200 toddlers at once, as the site's Excel import does. Kader and PPKBD add to their own village only (leave desa empty); an admin names the village in desa. Rows with a NIK already registered are refused. Returns what failed per row.",
      kind: "add",
      may: door === "user" ? (p) => p.role !== "admin" : undefined,
      input: {
        private_rows: z
          .array(optional({ ...fields, desa: text(120), posyandu: text(120), status: z.enum(["aktif", "nonaktif"]) }))
          .min(1)
          .max(200),
      },
      run: async (a, c) => {
        if (c.door === "user" && c.person.isAdmin) throw new Refused("Use the admin server for this.");
        return api(imports.POST, { method: "POST", path: "/api/balita/import", body: { rows: a.private_rows } });
      },
    }),
  ];
}
