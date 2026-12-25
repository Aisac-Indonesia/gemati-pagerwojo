import type { Module } from "./kit";

export const modules: readonly Module[] = [
  { key: "dashboard", title: "Dashboard", about: "Numbers, charts and recent activity for the role; the village statistics of a PPKBD." },
  { key: "balita", title: "Data Balita", about: "Toddlers: search, read, add, edit, move to trash, restore, import." },
  { key: "pendampingan", title: "Pendampingan", about: "Daily egg visits, including GENTING aid. Kader writes, PPKBD reads." },
  { key: "pengukuran", title: "Pengukuran", about: "Weight, height and circumference, with the nutrition status the site computes." },
  { key: "validasi", title: "Validasi", about: "Approve or reject toddlers, visits and measurements." },
  { key: "laporan", title: "Rekapitulasi & Laporan", about: "Recap per village." },
  { key: "desa", title: "Data Desa", about: "Villages and their statistics." },
  { key: "posyandu", title: "Data Posyandu", about: "Posyandu of each village." },
  { key: "pengguna", title: "Pengguna, Kader, PPKBD", about: "Accounts of kader and PPKBD." },
  { key: "audit", title: "Audit Log", about: "Who did what on the site." },
  { key: "pengaturan", title: "Pengaturan", about: "Application settings and the deployment in use." },
  { key: "profil", title: "Profil", about: "The connected account." },
];
