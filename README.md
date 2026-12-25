<p align="center">
  <img src="promo/logo.webp" alt="Logo GEMATI Pagerwojo — telur emas dilindungi lingkaran daun hijau" width="140">
</p>

# GEMATI Pagerwojo

![GEMATI - Sistem Informasi Pendampingan Makan Telur](promo/banner.png)

**Sistem Informasi Pendampingan Makan Telur Cegah Stunting** — Kecamatan Pagerwojo, Kabupaten Tulungagung.

Next.js 15 (App Router) · TypeScript · Tailwind · lucide-react · Drizzle ORM · **multi-database (Neon / PostgreSQL / MySQL)** · Recharts · Leaflet.

3 role: **Admin Kecamatan**, **PPKBD** (validasi per desa), **Kader/KPK** (input data). Dibangun mengikuti standar workflow `loop/` (Sainskerta): modular monolith, no foreign key, soft delete, snake_case.

---

## 1. Ringkasan Multi-Database (tanpa ketergantungan)

Aplikasi bisa jalan di **3 engine** dan **2 mode deploy**, dipilih lewat konfigurasi:

| Mode deploy | Engine yang didukung |
|-------------|----------------------|
| **Vercel** (serverless) | **Neon** (Postgres serverless) — WAJIB |
| **Non-Vercel** (VPS/Docker/self-host) | **PostgreSQL biasa** atau **MySQL/MariaDB** (Neon juga bisa) |

Engine dipilih via `DB_ENGINE` di `.env` **atau** lewat halaman **Superadmin → Deployment & DB** (Admin login → menu "Deployment & DB" → pilih mode + engine + isi koneksi + **Test Koneksi** + Simpan). Perubahan aktif setelah **migrate + restart**.

> Catatan: pemilihan engine adalah konfigurasi **saat deploy/boot**, bukan hot-swap runtime. Halaman Superadmin menyimpan pilihan + koneksi (ke `.env` pada self-host), lalu Anda menjalankan migrate & restart.

---

## 2. Prasyarat

- Node.js ≥ 20 (disarankan 22/24), npm ≥ 10
- Salah satu database: Neon / PostgreSQL / MySQL
- `git`

```bash
npm install
```

---

## 3. Konfigurasi `.env` per Engine

Buat file `.env` di root. Selalu isi `SESSION_SECRET` (dan opsional `PII_KEY` untuk enkripsi NIK/No.HP).

```env
SESSION_SECRET=ganti_dengan_string_acak_panjang
PII_KEY=ganti_dengan_kunci_enkripsi_pii
```

### A. Neon (Postgres serverless — untuk Vercel)
```env
DB_ENGINE=neon
DATABASE_URL=postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://user:pass@ep-xxx.region.aws.neon.tech/neondb?sslmode=require
```

### B. PostgreSQL biasa (VPS/Docker)
```env
DB_ENGINE=postgres
DEPLOY_TARGET=node
DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/gemati
# PGSSL=true   # aktifkan bila server Postgres pakai SSL
```

### C. MySQL / MariaDB (VPS/Docker)
```env
DB_ENGINE=mysql
DEPLOY_TARGET=node
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=rahasia
MYSQL_DATABASE=gemati
# atau satu baris:
# MYSQL_URL=mysql://root:rahasia@127.0.0.1:3306/gemati
```

---

## 4. Migrate & Seed per Engine

Skema & migrasi terpisah per dialek (`drizzle/pg`, `drizzle/mysql`). Seed sama untuk semua (`npm run db:seed`, otomatis mengikuti `DB_ENGINE`).

### A. Neon / Postgres
```bash
# buat/ubah migrasi (kalau ganti schema)
npm run db:generate:pg
# terapkan migrasi ke database
npm run db:migrate:pg
#   — atau cara cepat (sinkron langsung tanpa file migrasi):
#   npm run db:push:pg

# isi data awal
npm run db:seed
```

### B. MySQL
```bash
# pastikan database `gemati` sudah dibuat di server MySQL:
#   CREATE DATABASE gemati CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

npm run db:generate:mysql       # (opsional, sudah ada file bawaan)
npm run db:migrate:mysql        # terapkan skema
#   — atau: npm run db:push:mysql

npm run db:seed                 # DB_ENGINE=mysql di .env
```

> Ganti engine = ubah `DB_ENGINE` di `.env` (atau lewat halaman Superadmin) → jalankan migrate engine tsb → `npm run db:seed` → restart.

Akun demo setelah seed:
| Role | Username | Password |
|------|----------|----------|
| Admin | `admin` | `admin123` |
| PPKBD | `ppkbd.mulyosari` | `kader123` |
| Kader | `kader.mulyosari01` | `kader123` |

---

## 5. Menjalankan (development)

```bash
npm run dev          # http://localhost:3000
```

Build & start production lokal:
```bash
npm run build
npm run start
```

---

## 6. Deploy ke **Vercel** (dengan Neon)

1. Buat database di **Neon** (https://neon.tech) → salin connection string.
2. Push repo ke GitHub, import project di **Vercel**.
3. Di **Vercel → Settings → Environment Variables**, isi:
   ```
   DB_ENGINE=neon
   DATABASE_URL=postgresql://...-pooler...neon.tech/neondb?sslmode=require
   DATABASE_URL_UNPOOLED=postgresql://...neon.tech/neondb?sslmode=require
   SESSION_SECRET=...
   PII_KEY=...
   ```
   (Di Vercel, engine terkunci ke Neon otomatis.)
4. Jalankan migrasi + seed **sekali** dari lokal (arahkan ke DB Neon produksi):
   ```bash
   npm run db:migrate:pg
   npm run db:seed
   ```
5. **Deploy**. Framework preset: **Next.js** (sudah otomatis).

> Vercel serverless tidak bisa menulis `.env` — konfigurasi via dashboard Environment Variables, lalu redeploy.

---

## 7. Deploy **Non-Vercel** (VPS / Docker) — Postgres biasa / MySQL

> **DomaiNesia (cPanel Hosting) + Neon?** Lihat panduan khusus langkah demi langkah: [`DEPLOY-DOMAINESIA.md`](DEPLOY-DOMAINESIA.md) (pakai `server.js` + fitur cPanel "Setup Node.js App").

### Opsi A — VPS (Node + PM2 + Nginx)
```bash
# di server
git clone <repo> && cd gemati-pagerwojo
npm install
# buat .env sesuai engine (bagian 3B atau 3C)
npm run db:migrate:pg   # atau db:migrate:mysql
npm run db:seed
npm run build
# jalankan (contoh PM2)
npm i -g pm2
pm2 start "npm run start" --name gemati
pm2 save
```
Nginx reverse proxy ke `localhost:3000` + SSL (certbot):
```nginx
server {
  server_name gemati.example.go.id;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }
}
# certbot --nginx -d gemati.example.go.id
```

### Opsi B — Docker Compose (app + Postgres/MySQL)
Contoh dengan MySQL:
```yaml
services:
  db:
    image: mysql:8
    environment:
      MYSQL_ROOT_PASSWORD: rahasia
      MYSQL_DATABASE: gemati
    ports: ["3306:3306"]
    volumes: ["dbdata:/var/lib/mysql"]
  app:
    build: .
    environment:
      DB_ENGINE: mysql
      DEPLOY_TARGET: node
      MYSQL_HOST: db
      MYSQL_USER: root
      MYSQL_PASSWORD: rahasia
      MYSQL_DATABASE: gemati
      SESSION_SECRET: ganti_ini
      PII_KEY: ganti_ini
    ports: ["3000:3000"]
    depends_on: [db]
volumes: { dbdata: {} }
```
Setelah `docker compose up -d`, jalankan migrate + seed di dalam container app:
```bash
docker compose exec app npm run db:migrate:mysql
docker compose exec app npm run db:seed
```
(Untuk Postgres biasa: ganti service `db` ke `image: postgres:16`, set `DB_ENGINE=postgres` + `DATABASE_URL=postgresql://...@db:5432/gemati`, jalankan `db:migrate:pg`.)

---

## 8. Halaman Superadmin → Deployment & DB

Login sebagai **Admin** → menu **"Deployment & DB"**:
- Pilih **Mode Deployment** (Vercel / Non-Vercel) — Vercel otomatis mengunci engine ke Neon.
- Pilih **Engine** (Neon / Postgres / MySQL).
- Isi **Koneksi** lalu klik **Test Koneksi** (mengecek koneksi live + versi server).
- **Simpan** — menyimpan pilihan (dan koneksi ke `.env` pada self-host). Lalu jalankan migrate engine terkait + **restart** aplikasi.

---

## MCP (menyambungkan AI)

Server MCP untuk kader/PPKBD ada di `/mcp`, untuk admin di `/mcp/admin`. Lihat [docs/MCP.md](docs/MCP.md).

---

## 9. Struktur Proyek (Modular Monolith)

```
src/
├── app/(app)/*        # halaman terproteksi per role (sidebar + topbar)
├── app/api/*          # REST endpoints (controller)
├── modules/*          # service per domain (business logic)
├── db/                # schema.pg.ts, schema.mysql.ts, schema.ts (barrel), index.ts (factory), repo.ts, seed.ts
├── lib/               # db-config, db-test, session, crypto (PII), rateLimit, query, menu, gizi, utils
└── middleware.ts      # role guard (edge)
drizzle/pg  drizzle/mysql   # migrasi per dialek
dataroom/                    # referensi desain + 52 screenshot app asli
loop/                        # workflow Sainskerta
```

---

## 10. Troubleshooting

| Masalah | Solusi |
|---------|--------|
| `DATABASE_URL tidak ditemukan` | Pastikan `.env` terisi & (untuk script) pakai `--env-file=.env` (sudah di npm scripts) |
| Postgres SSL error/warning | Tambah `?sslmode=require` di URL, atau `PGSSL=true`; warning `sslmode` node-postgres aman diabaikan |
| MySQL `ECONNREFUSED` | Server MySQL belum jalan / host-port salah; cek via **Test Koneksi** |
| Ganti engine tidak berubah | Setelah ubah `.env`/Superadmin, **restart** app dan jalankan migrate engine baru |
| Vercel "no public output" | Framework preset harus **Next.js** (bukan "Other") |
| Data NIK tampak acak di DB | Normal — NIK & No.HP dienkripsi AES-256-GCM (`crypto.ts`), didekripsi di aplikasi |

---

## 11. Standar loop & Audit

Kepatuhan aturan `loop/` didokumentasikan di `architecture-decisions.md`, progres di `progress.md`, dan hasil audit keamanan/performa di `audit-report.md`. Ringkas: modular monolith ✅, no FK ✅, soft delete + restore + trashed ✅, snake_case ✅, migration ✅, backend-first ✅, rate-limit login ✅, enkripsi PII ✅.

---

## 📱 Tampilan Aplikasi

| | |
|:---:|:---:|
| **Dashboard Admin** | **Dashboard Kader** |
| ![Dashboard Admin](dataroom/screenshots/admin/01-dashboard-top.jpg) | ![Dashboard Kader](dataroom/screenshots/kader/01-dashboard-top.jpg) |
| **Form Pengukuran (Kader)** | **Rekapitulasi (Admin)** |
| ![Form Pengukuran](dataroom/screenshots/kader/05-pengukuran-form.jpg) | ![Rekapitulasi](dataroom/screenshots/admin/14-rekapitulasi.jpg) |

---

## 🎨 Brand & Promotion Kit

Aset promosi siap pakai ada di [`promo/`](promo/). Logo adalah emblem telur emas
yang dipeluk lingkaran daun hijau dengan garis grafik pertumbuhan — identitas
visual program makan telur untuk cegah stunting. Paletnya tetap mengikuti
spesifikasi brand di [`dataroom/01-DESIGN-TOKENS.md`](dataroom/01-DESIGN-TOKENS.md)
(hijau `#2e7d32` + amber telur `#FBC02D`).

| Aset | File | Kegunaan |
| --- | --- | --- |
| Logo mark | `promo/logo.webp` | Ikon / avatar (1024x1024, dari design tokens) |
| Logo lockup | `promo/logo-wordmark.webp` | Docs, kop surat, slide |
| Software box | `promo/software-box.webp` | Render produk 3D |
| Poster | `promo/poster.webp` | Key art / cetak (portrait) |
| Banner | `promo/banner.webp` | Hero wide / header README |
| Social preview | `promo/social-preview.png` | GitHub/Open Graph (1280x640) |
| Feature showcase | `promo/feature-showcase.webp` | Dashboard, Data Balita, Validasi, Laporan |
| Social square | `promo/social-square.png` | Post IG / X (1:1) |
| Video iklan | `promo/gemati-ad-15s.mp4` | Iklan 15 detik 1080p + audio |

Palet brand: hijau `#2e7d32`, amber telur `#FBC02D`, hijau-hitam `#0b140f`.

<p align="center">
  <img src="promo/software-box.webp" alt="Kemasan GEMATI Pagerwojo — krat telur dengan sleve hijau" width="380">
  &nbsp;&nbsp;
  <img src="promo/poster.webp" alt="Poster GEMATI Pagerwojo — telur emas dan daun" width="380">
</p>

---

<!-- GRAPHIFY:START -->
## Architecture & Code Graph (Graphify)

> **For AI Agents & Engineers:** Start here before grepping the repository. Read [`docs/architecture/GRAPH_REPORT.md`](docs/architecture/GRAPH_REPORT.md) or query [`graphify-out/graph.json`](graphify-out/graph.json) to trace dependencies and blast radius with minimal context tokens.

| Metric | Value |
|---|---|
| **Code Files Indexed** | 155 files (~13,822 LoC, avg 89 LoC/file) |
| **AST Knowledge Graph** | 836 nodes · 3,141 edges · 25 communities |
| **Import Cycles** | 0 |
| **Graph Snapshot Commit** | `0bbad9a` (2026-12-21) |

### Layer Breakdown
| Layer | Files | LoC |
|---|---:|---:|
| **Modules / Services** | 38 | 7,814 |
| **UI Components** | 15 | 1,674 |
| **API / Routes** | 49 | 1,504 |
| **Core Libs** | 15 | 1,062 |
| **Database / Models** | 7 | 1,000 |
| **Pages / Views** | 30 | 713 |
| **Middleware** | 1 | 55 |

### Top God Nodes (Highest Blast Radius)
| Symbol | File | Connections |
|---|---|---:|
| `handle()` | `src/lib/api.ts` | 120 |
| `requireAuth()` | `src/lib/api.ts` | 114 |
| `ok()` | `src/lib/api.ts` | 112 |
| `logAudit()` | `src/modules/auth/service.ts` | 75 |
| `apiFetch()` | `src/lib/useApi.ts` | 64 |
| `api.ts` | `src/lib/api.ts` | 63 |
| `bad()` | `src/lib/api.ts` | 59 |
| `balita/service.ts` | `src/modules/balita/service.ts` | 54 |

### Artifacts & Quick Agent Commands
- **Human & Agent Report:** [`docs/architecture/GRAPH_REPORT.md`](docs/architecture/GRAPH_REPORT.md)
- **Interactive Offline Graph (HTML):** [`docs/architecture/code_graph_report.html`](docs/architecture/code_graph_report.html)
- **Queryable Graph JSON:** [`graphify-out/graph.json`](graphify-out/graph.json)

```bash
# Refresh AST graph locally (zero LLM cost)
graphify update . --force

# Query connections / blast radius without full-repo grep
graphify explain "<SymbolName>" --graph graphify-out/graph.json
graphify affected "<SymbolName>" --graph graphify-out/graph.json
graphify path "<FromNode>" "<ToNode>" --graph graphify-out/graph.json
```
<!-- GRAPHIFY:END -->
