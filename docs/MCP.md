# MCP: menyambungkan AI ke GEMATI Pagerwojo

Claude, ChatGPT, Cursor, dan aplikasi AI lain bisa bekerja langsung dengan aplikasi ini. Ada dua server yang terpisah:

| Alamat | Untuk | Jangkauan |
|---|---|---|
| `https://<domain>/mcp` | semua akun (Kader, PPKBD) | seperti di situs: kader keluarga dampingannya sendiri, PPKBD desanya sendiri |
| `https://<domain>/mcp/admin` | role `admin` (Admin Kecamatan) | seluruh kecamatan |

Izinnya terpisah: token dari alamat yang satu tidak diterima di alamat yang lain. Di `/mcp` tidak ada yang menjadi admin: akun admin di sana diperlakukan sebagai kader tanpa desa.

## Menyambungkan

1. Buka `/mcp/connections` (tautan **Sambungkan AI** di menu samping) dan salin alamatnya.
2. Tempel di aplikasi AI. Di Claude: Settings, Connectors, Add custom connector. Di Claude Code: `claude mcp add --transport http gemati https://<domain>/mcp`.
3. Masuk, baca halaman izinnya, lalu tekan **Izinkan**. Izin menulis bisa dimatikan; untuk admin, izin menulis harus dicentang sendiri.

Sambungan bisa diputus kapan saja di halaman yang sama. Akun yang dinonaktifkan atau dihapus langsung terputus.

**Perhatikan:** ini data kesehatan balita. Apa yang dibaca AI dikirim ke penyedia aplikasi AI tersebut; pastikan penggunaannya diizinkan instansi (UU PDP).

## Modul dan tool

### `/mcp`

| Modul | Membaca | Menambah, mengubah, menghapus |
|---|---|---|
| Dashboard | `get_dashboard` | - |
| Data Balita | `list_children`, `list_deleted_children`, `get_child`, `list_villages`, `list_posyandu_options` | `create_child`, `update_child`, `delete_child`, `restore_child`, `import_children` |
| Pendampingan | `list_visits`, `list_deleted_visits`, `get_visit` | `delete_visit`, `restore_visit`, `create_visit`, `update_visit`, `import_visits` |
| Pengukuran | `list_measurements`, `list_deleted_measurements`, `get_measurement` | `delete_measurement`, `restore_measurement`, `create_measurement`, `update_measurement`, `import_measurements` |
| Profil | `get_profile` | - |

### `/mcp/admin`

| Modul | Membaca | Menambah, mengubah, menghapus |
|---|---|---|
| Dashboard | `get_dashboard` | - |
| Data Balita | `list_children`, `list_deleted_children`, `get_child`, `list_villages`, `list_posyandu_options` | `create_child`, `update_child`, `delete_child`, `restore_child`, `import_children` |
| Pendampingan | `list_visits`, `list_deleted_visits`, `get_visit` | `delete_visit`, `restore_visit`, `create_visit`, `update_visit`, `import_visits` |
| Pengukuran | `list_measurements`, `list_deleted_measurements`, `get_measurement` | `delete_measurement`, `restore_measurement`, `create_measurement`, `update_measurement`, `import_measurements` |
| Validasi | `list_validations` | `set_validation` |
| Rekapitulasi & Laporan | `get_recap` | - |
| Data Desa | `list_village_statistics`, `list_deleted_villages`, `get_village` | `create_village`, `update_village`, `delete_village`, `restore_village`, `import_villages` |
| Data Posyandu | `list_posyandu`, `list_deleted_posyandu`, `get_posyandu` | `create_posyandu`, `update_posyandu`, `delete_posyandu`, `restore_posyandu`, `import_posyandu` |
| Pengguna, Kader, PPKBD | `list_users`, `list_deleted_users`, `get_user` | `create_user`, `update_user`, `set_user_active`, `delete_user`, `restore_user`, `import_users` |
| Audit Log | `list_audit_log` | - |
| Pengaturan | `get_settings`, `get_deployment` | `update_settings` |
| Profil | `get_profile` | - |

Tool `whoami` ada di keduanya. `/mcp/admin` punya lebih dari 45 tool, jadi dikelompokkan: `describe_module`, lalu `read_data`, `save_data`, `delete_data`.

Di `/mcp`, tool menulis balita mengikuti role: kader menambah balita dan mencatat kunjungan serta pengukuran; PPKBD mengubah, menghapus, dan mengimpor balita desanya, memvalidasi, dan melihat rekap.

### Data pribadi

- NIK dan No. HP balita disamarkan di daftar; `get_child` baru memberi nomor penuh bila diminta (`show_full_numbers`), seperti tombol "lihat" di halaman detail.
- Foto tidak pernah dikirim. Koordinat kunjungan hanya untuk kader pemiliknya dan admin.
- Kader hanya bekerja di desanya sendiri. PPKBD tanpa desa tidak mendapat apa pun.
- Isi input berawalan `private_` (NIK, nama, catatan kesehatan) tidak disimpan di `mcp_audit`.

## Sengaja tidak ada

- Password: ubah password, reset password. Akun yang dibuat lewat MCP memakai password acak; admin menekan **Reset Password** di situs sebelum dipakai.
- Membuat, mengubah, menonaktifkan, menghapus, atau memulihkan akun `admin`.
- Hapus permanen (purge) dan aksi massal. Hapus biasa (ke Sampah) tersedia per data.
- Mengubah koneksi database (`/api/superadmin/*` selain membaca status).
- Sinkronisasi Google Spreadsheet (`/api/sync/sheets`, token sendiri), login/logout, ekspor Excel/PDF (lakukan di situs).

## Menyalakan

Jalankan migrasi seperti biasa: `npm run db:migrate:pg` atau `npm run db:migrate:mysql` (file `0002_mcp.sql`, lima tabel `mcp_*`, tabel lama tidak diubah). Bila belum dijalankan, tabel dibuat sendiri pada permintaan pertama; kalau user database tidak boleh membuat tabel, `/mcp` menjawab 503 dan bagian lain tetap normal.

MySQL/MariaDB: sign-in MCP berjalan, tetapi daftar data di aplikasi sendiri memakai SQL khusus PostgreSQL (`::int`, `ilike`), sehingga tool yang memakainya gagal sebagaimana halamannya.

| Variabel (opsional) | Guna |
|---|---|
| `MCP_DISABLED=1` | mematikan kedua server |
| `MCP_ADMIN_DISABLED=1` | mematikan `/mcp/admin` saja |
| `MCP_PUBLIC_URL` | alamat situs, kalau proxy menyembunyikan nama domain aslinya |

## Untuk pengembang

- `src/lib/mcp/app.ts`: siapa yang boleh masuk. `src/lib/mcp/ops/`: tool per modul. `src/lib/mcp/kit/`: protokol dan sign-in, sama di semua proyek.
- Tool memanggil route handler `/api/*` yang sudah ada, jadi validasi dan audit log tetap satu tempat; `getSession()` menjawab dengan orang yang menyambungkan AI selama tool berjalan.
- Beberapa route (`pendampingan/[id]`, `pengukuran/[id]`, `validasi`, restore) tidak memeriksa milik siapa: pemeriksaannya ada di tool (`ops/common.ts`). Tool baru wajib memakainya.
- SQL milik kit berjalan lewat koneksi Drizzle aplikasi (`src/lib/mcp/sql.ts`), jadi Neon, PostgreSQL, dan MySQL memakai jalur yang sama.
