// Dashboard, validasi, rekapitulasi dan profil.

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import * as dashboard from "@/app/api/dashboard/route";
import * as validations from "@/app/api/validasi/route";
import * as validation from "@/app/api/validasi/[tipe]/[id]/route";
import * as recap from "@/app/api/rekap/route";
import * as profile from "@/app/api/profil/route";
import { db } from "@/db";
import { balita, pendampingan, pengukuran, VALIDASI } from "@/db/schema";
import { api, childScope, id, op, page, ppkbdOnly, Refused, who, type Door } from "./common";

const TYPES = { balita, pendampingan, pengukuran } as const;

export function generalOps(door: Door) {
  return [
    op({
      module: "dashboard",
      name: "get_dashboard",
      title: "Dashboard",
      pinned: true,
      about: "The dashboard of this account: totals, charts per month and week, nutrition status. PPKBD: own village with kader ranking; kader: own families; admin: the whole kecamatan per village.",
      kind: "read",
      run: async () => api(dashboard.GET, { path: "/api/dashboard" }),
    }),
    op({
      module: "validasi",
      name: "list_validations",
      title: "Records to validate",
      pinned: true,
      about: "Toddlers, visits and measurements with their validation status, newest first, and the counts per status. PPKBD: own village.",
      kind: "read",
      may: ppkbdOnly(door),
      input: { status: z.enum(VALIDASI).optional(), ...page },
      run: async (a, c) => {
        const me = who(c);
        if (me.role === "kader") throw new Refused("Only a PPKBD or the administrator validates.");
        childScope(me); // PPKBD tanpa desa: query situs tidak membatasi apa pun
        const res = await api(validations.GET, { path: "/api/validasi", query: { status: a.status } });
        const from = (a.page - 1) * a.page_size;
        return {
          counts: res.counts,
          total: res.items.length,
          page: a.page,
          rows: res.items.slice(from, from + a.page_size).map((i: any) => ({ type: i.tipe_key, id: i.id, child: i.balita_nama, detail: i.detail, date: i.tanggal, kader: i.kader_nama, validasi_status: i.validasi_status })),
        };
      },
    }),
    op({
      module: "validasi",
      name: "set_validation",
      title: "Approve or reject",
      pinned: true,
      about: "Sets one record to disetujui, ditolak or menunggu. type and id come from list_validations. Approve only what the user checked.",
      kind: "change",
      may: ppkbdOnly(door),
      input: { type: z.enum(["balita", "pendampingan", "pengukuran"]), record_id: id("list_validations"), status: z.enum(VALIDASI) },
      run: async (a, c) => {
        const me = who(c);
        if (me.role === "kader") throw new Refused("Only a PPKBD or the administrator validates.");
        // Route situs tidak memeriksa desa: cek dulu bahwa catatannya milik desa PPKBD ini.
        const t = TYPES[a.type] as typeof pendampingan;
        const [row] = await db
          .select()
          .from(t)
          .where(and(eq(t.id, a.record_id), isNull(t.deleted_at)))
          .limit(1);
        const childId = row ? (a.type === "balita" ? row.id : row.balita_id) : 0;
        const [child] = await db
          .select({ id: balita.id })
          .from(balita)
          .where(and(eq(balita.id, childId), isNull(balita.deleted_at), childScope(me)))
          .limit(1);
        if (!row || !child) throw new Refused("No such record to validate for this account. Use list_validations.");
        await api(validation.PATCH, { method: "PATCH", path: `/api/validasi/${a.type}/${a.record_id}`, params: { tipe: a.type, id: String(a.record_id) }, body: { status: a.status } });
        return { type: a.type, id: a.record_id, validasi_status: a.status };
      },
    }),
    op({
      module: "laporan",
      name: "get_recap",
      title: "Recap per village",
      about: "Toddlers, visits, validated visits, stunting risk and average weight and height per village. A PPKBD gets their own village. The figures cover all data, not one month.",
      kind: "read",
      may: ppkbdOnly(door),
      input: { village_id: id("list_villages").optional() },
      run: async (a, c) => {
        if (who(c).role === "kader") throw new Refused("Reports are for the PPKBD and the administrator.");
        return api(recap.GET, { path: "/api/rekap", query: { desa_id: a.village_id } });
      },
    }),
    op({
      module: "profil",
      name: "get_profile",
      title: "My profile",
      about: "The connected account. Passwords are changed on the site.",
      kind: "read",
      run: async () => {
        const u = await api(profile.GET, { path: "/api/profil" });
        return { id: u.id, name: u.nama, username: u.username, role: u.role, village: u.desa_nama, phone: u.phone, email: u.email, last_login: u.last_login };
      },
    }),
  ];
}
