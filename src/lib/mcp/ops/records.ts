// Pendampingan (kunjungan makan telur) dan Pengukuran. Route /[id], /restore dan
// import di situs tidak memeriksa milik siapa: pemeriksaannya ada di sini.

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import * as visits from "@/app/api/pendampingan/route";
import * as visit from "@/app/api/pendampingan/[id]/route";
import * as visitRestore from "@/app/api/pendampingan/[id]/restore/route";
import * as visitTrash from "@/app/api/pendampingan/trashed/route";
import * as visitImport from "@/app/api/pendampingan/import/route";
import * as measures from "@/app/api/pengukuran/route";
import * as measure from "@/app/api/pengukuran/[id]/route";
import * as measureRestore from "@/app/api/pengukuran/[id]/restore/route";
import * as measureTrash from "@/app/api/pengukuran/trashed/route";
import * as measureImport from "@/app/api/pengukuran/import/route";
import { db } from "@/db";
import { balita } from "@/db/schema";
import { blindIndex } from "@/lib/crypto";
import { api, childScope, day, id, kaderOnly, listQuery, op, ownChild, ownRecord, page, paged, Refused, text, who, type Door } from "./common";
import type { Me } from "../person";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");
const NIK = text(20).regex(/^\d{6,20}$/, "digits only");

const visitRow = (r: any) => ({
  id: r.id,
  date: r.tanggal,
  time: r.jam,
  child_id: r.balita_id,
  child: r.balita_nama,
  day_number: r.hari_ke,
  ate_egg: r.makan_telur,
  eggs: r.jumlah_butir,
  genting_target: r.sasaran_genting,
  genting_aid: r.bantuan_genting,
  foster_parent: r.nama_ota,
  companion: r.nama_pendamping,
  note: r.keterangan,
  validasi_status: r.validasi_status,
});
const measureRow = (r: any) => ({
  id: r.id,
  date: r.tanggal,
  child_id: r.balita_id,
  child: r.balita_nama,
  age: r.balita_umur,
  weight_kg: r.berat_badan,
  height_cm: r.tinggi_badan,
  head_cm: r.lingkar_kepala,
  arm_cm: r.lingkar_lengan_atas,
  z_score: r.z_score,
  nutrition: r.status_gizi,
  stunting_risk: r.risiko_stunting,
  validasi_status: r.validasi_status,
});

const visitFields = z
  .object({
    jam: time.nullable(),
    makan_telur: z.boolean(),
    jumlah_butir: z.number().int().min(0).max(30).nullable(),
    sasaran_genting: z.boolean(),
    bantuan_genting: text(500).nullable(),
    nama_ota: text(150).nullable(),
    nama_pendamping: text(150).nullable(),
    keterangan: text(1000).nullable(),
  })
  .strict()
  .partial();
const sizes = z
  .object({
    berat_badan: z.number().min(0.5).max(60),
    tinggi_badan: z.number().min(30).max(150),
    lingkar_kepala: z.number().min(10).max(80).nullable(),
    lingkar_lengan_atas: z.number().min(5).max(50).nullable(),
  })
  .strict()
  .partial();

/** Import situs mencari NIK di semua balita: kader hanya boleh NIK keluarganya sendiri. */
async function checkRows(me: Me, rows: { nik?: string }[]) {
  if (me.role === "admin") return;
  const all = await db.select({ hash: balita.nik_hash, kader: balita.kader_id }).from(balita).where(isNull(balita.deleted_at));
  const own = new Set(all.filter((r) => r.kader === me.uid).map((r) => r.hash));
  const foreign = new Set(all.filter((r) => r.kader !== me.uid).map((r) => r.hash));
  rows.forEach((r, i) => {
    const hash = blindIndex(String(r.nik ?? "").trim());
    if (!hash || !own.has(hash) || foreign.has(hash)) throw new Refused(`Row ${i + 1}: this NIK is not a toddler of your own families. Nothing was imported.`);
  });
}

export function recordOps(door: Door) {
  const writes = kaderOnly(door);
  const needWriter = (me: Me) => {
    if (me.role === "ppkbd") throw new Refused("A PPKBD reads and validates, and does not write visits or measurements.");
  };
  const kinds = [
    { kind: "pendampingan" as const, one: "visit", many: "visits", row: visitRow, list: visits, item: visit, restore: visitRestore, trash: visitTrash, imports: visitImport, path: "/api/pendampingan" },
    { kind: "pengukuran" as const, one: "measurement", many: "measurements", row: measureRow, list: measures, item: measure, restore: measureRestore, trash: measureTrash, imports: measureImport, path: "/api/pengukuran" },
  ];

  const shared = kinds.flatMap((k) => [
    op({
      module: k.kind,
      name: `list_${k.many}`,
      title: `List ${k.many}`,
      pinned: k.kind === "pendampingan",
      about: `${k.many} this account sees (kader: the ones they recorded; PPKBD: own village; admin: all), newest first.`,
      kind: "read",
      input: { ...page, child_id: id("list_children").optional() },
      run: async (a, c) => {
        childScope(who(c)); // PPKBD tanpa desa: query situs tidak membatasi apa pun
        return paged(await api(k.list.GET, { path: k.path, query: { ...listQuery(a), balita_id: a.child_id } }), k.row as (r: any) => object);
      },
    }),
    op({
      module: k.kind,
      name: `list_deleted_${k.many}`,
      title: `Deleted ${k.many}`,
      about: `${k.many} in the trash that can be restored.`,
      kind: "read",
      may: writes,
      input: { ...page },
      run: async (a, c) => {
        needWriter(who(c));
        return paged(await api(k.trash.GET, { path: `${k.path}/trashed`, query: listQuery(a) }), k.row as (r: any) => object);
      },
    }),
    op({
      module: k.kind,
      name: `delete_${k.one}`,
      title: `Delete a ${k.one}`,
      about: `Moves one ${k.one} to the trash (restore_${k.one} brings it back).`,
      kind: "delete",
      may: writes,
      input: { [`${k.one}_id`]: id(`list_${k.many}`) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        const r = await ownRecord(me, k.kind, (a as any)[`${k.one}_id`]);
        await api(k.item.DELETE, { method: "DELETE", path: `${k.path}/${r.id}`, params: { id: String(r.id) } });
        return { deleted: r.id };
      },
    }),
    op({
      module: k.kind,
      name: `restore_${k.one}`,
      title: `Restore a ${k.one}`,
      about: `Brings one ${k.one} back from the trash.`,
      kind: "change",
      may: writes,
      input: { [`${k.one}_id`]: id(`list_deleted_${k.many}`) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        const r = await ownRecord(me, k.kind, (a as any)[`${k.one}_id`], true);
        await api(k.restore.PATCH, { method: "PATCH", path: `${k.path}/${r.id}/restore`, params: { id: String(r.id) } });
        return { restored: r.id };
      },
    }),
  ]);

  return [
    ...shared,
    op({
      module: "pendampingan",
      name: "get_visit",
      title: "Read one visit",
      about: "One egg visit with everything recorded. The place is given to the kader and admin, as on their form; photos are not sent.",
      kind: "read",
      input: { visit_id: id("list_visits") },
      run: async ({ visit_id }, c) => {
        const me = who(c);
        await ownRecord(me, "pendampingan", visit_id);
        const r = await api(visit.GET, { path: `/api/pendampingan/${visit_id}`, params: { id: String(visit_id) } });
        const child = await db.select({ nama: balita.nama }).from(balita).where(eq(balita.id, r.balita_id)).limit(1);
        return {
          ...visitRow({ ...r, balita_nama: child[0]?.nama }),
          latitude: me.role === "ppkbd" ? undefined : r.lokasi_lat,
          longitude: me.role === "ppkbd" ? undefined : r.lokasi_lng,
          has_photo: !!r.foto_dokumentasi,
        };
      },
    }),
    op({
      module: "pendampingan",
      name: "create_visit",
      title: "Record a visit",
      pinned: true,
      about: "Records one daily egg visit (validasi menunggu); the day number is counted by the site. makan_telur is required. When sasaran_genting is true, bantuan_genting is required. Photo and location are added on the site.",
      kind: "add",
      may: writes,
      input: { child_id: id("list_children"), date: day, private_visit: visitFields.required({ makan_telur: true }) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        await ownChild(me, a.child_id);
        const r = await api(visits.POST, { method: "POST", path: "/api/pendampingan", body: { ...a.private_visit, balita_id: a.child_id, tanggal: a.date } });
        return { created: { id: r.id, day_number: r.hari_ke } };
      },
    }),
    op({
      module: "pendampingan",
      name: "update_visit",
      title: "Edit a visit",
      about: "Changes only the given fields. The child of a visit cannot be changed.",
      kind: "change",
      may: writes,
      input: { visit_id: id("list_visits"), date: day.optional(), private_visit: visitFields.optional() },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        const r = await ownRecord(me, "pendampingan", a.visit_id);
        const v = { ...a.private_visit };
        if (!(v.makan_telur ?? r.makan_telur)) v.jumlah_butir = undefined;
        if (!(v.sasaran_genting ?? r.sasaran_genting)) v.bantuan_genting = undefined;
        else if (v.bantuan_genting === null || v.bantuan_genting === "") throw new Refused("bantuan_genting is required while sasaran_genting is true.");
        await api(visit.PUT, { method: "PUT", path: `/api/pendampingan/${r.id}`, params: { id: String(r.id) }, body: { ...v, tanggal: a.date } });
        return { updated: r.id };
      },
    }),
    op({
      module: "pendampingan",
      name: "import_visits",
      title: "Import visits",
      about: "Records up to 200 visits at once, matched by the child's NIK, under the connected account as companion. A kader may only name NIKs of their own families.",
      kind: "add",
      may: writes,
      input: { private_rows: z.array(visitFields.omit({ nama_pendamping: true }).extend({ nik: NIK, tanggal: day })).min(1).max(200) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        await checkRows(me, a.private_rows);
        // The site's import reads "ya"/"tidak".
        const yes = (b: boolean | undefined) => (b === undefined ? undefined : b ? "ya" : "tidak");
        const rows = a.private_rows.map((r) => ({ ...r, makan_telur: yes(r.makan_telur), sasaran_genting: yes(r.sasaran_genting) }));
        return api(visitImport.POST, { method: "POST", path: "/api/pendampingan/import", body: { rows } });
      },
    }),
    op({
      module: "pengukuran",
      name: "get_measurement",
      title: "Read one measurement",
      about: "One measurement with z-score, nutrition status and stunting risk as the site computed them.",
      kind: "read",
      input: { measurement_id: id("list_measurements") },
      run: async ({ measurement_id }, c) => {
        await ownRecord(who(c), "pengukuran", measurement_id);
        const r = await api(measure.GET, { path: `/api/pengukuran/${measurement_id}`, params: { id: String(measurement_id) } });
        const child = await db.select({ nama: balita.nama }).from(balita).where(eq(balita.id, r.balita_id)).limit(1);
        return measureRow({ ...r, balita_nama: child[0]?.nama });
      },
    }),
    op({
      module: "pengukuran",
      name: "create_measurement",
      title: "Record a measurement",
      about: "Records weight (kg) and height (cm) of a toddler on a date; the site computes z-score, nutrition status and stunting risk. Never estimate a value.",
      kind: "add",
      may: writes,
      input: { child_id: id("list_children"), date: day, private_measure: sizes.required({ berat_badan: true, tinggi_badan: true }) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        await ownChild(me, a.child_id);
        const r = await api(measures.POST, { method: "POST", path: "/api/pengukuran", body: { ...a.private_measure, balita_id: a.child_id, tanggal: a.date } });
        return { created: { id: r.id, z_score: r.z_score, nutrition: r.status_gizi, stunting_risk: r.risiko_stunting } };
      },
    }),
    op({
      module: "pengukuran",
      name: "update_measurement",
      title: "Edit a measurement",
      about: "Changes only the given fields; the site recomputes the nutrition status. The child cannot be changed.",
      kind: "change",
      may: writes,
      input: { measurement_id: id("list_measurements"), date: day.optional(), private_measure: sizes.optional() },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        const r = await ownRecord(me, "pengukuran", a.measurement_id);
        await api(measure.PUT, { method: "PUT", path: `/api/pengukuran/${r.id}`, params: { id: String(r.id) }, body: { ...a.private_measure, tanggal: a.date } });
        return { updated: r.id };
      },
    }),
    op({
      module: "pengukuran",
      name: "import_measurements",
      title: "Import measurements",
      about: "Records up to 200 measurements at once, matched by the child's NIK. A kader may only name NIKs of their own families.",
      kind: "add",
      may: writes,
      input: { private_rows: z.array(sizes.required({ berat_badan: true, tinggi_badan: true }).extend({ nik: NIK, tanggal: day })).min(1).max(200) },
      run: async (a, c) => {
        const me = who(c);
        needWriter(me);
        await checkRows(me, a.private_rows);
        return api(measureImport.POST, { method: "POST", path: "/api/pengukuran/import", body: { rows: a.private_rows } });
      },
    }),
  ];
}
