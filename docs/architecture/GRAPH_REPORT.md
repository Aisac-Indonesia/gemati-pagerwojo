# Graph Report - src  (2026-12-21)

## Corpus Check
- 156 files · ~52,233 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 836 nodes · 3141 edges · 25 communities (23 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0bbad9a4`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- handle
- session.ts
- primitives.tsx
- index.ts
- Card
- PpkbdDashboard.tsx
- PengukuranForm.tsx
- balita/service.ts
- apiFetch
- deployment/route.ts
- desa/service.ts
- BalitaDetail.tsx
- useToast
- pengukuran/service.ts
- schema.ts
- dashboard/service.ts
- UserManager.tsx
- main
- exporter.ts
- DataTable
- DataToolbar.tsx
- schema.mysql.ts
- BalitaList

## God Nodes (most connected - your core abstractions)
1. `handle()` - 120 edges
2. `requireAuth()` - 114 edges
3. `ok()` - 112 edges
4. `logAudit()` - 75 edges
5. `apiFetch()` - 64 edges
6. `bad()` - 59 edges
7. `Button()` - 40 edges
8. `Card()` - 40 edges
9. `PageHeader()` - 39 edges
10. `useList()` - 39 edges

## Surprising Connections (you probably didn't know these)
- `save()` --calls--> `apiFetch()`  [EXTRACTED]
  src/modules/balita/BalitaForm.tsx → src/lib/useApi.ts
- `save()` --calls--> `apiFetch()`  [EXTRACTED]
  src/modules/pendampingan/PendampinganForm.tsx → src/lib/useApi.ts
- `save()` --calls--> `apiFetch()`  [EXTRACTED]
  src/modules/pengukuran/PengukuranForm.tsx → src/lib/useApi.ts
- `simpan()` --calls--> `apiFetch()`  [EXTRACTED]
  src/modules/profil/ProfilPage.tsx → src/lib/useApi.ts
- `save()` --calls--> `apiFetch()`  [EXTRACTED]
  src/modules/settings/SettingsForm.tsx → src/lib/useApi.ts

## Import Cycles
- None detected.

## Communities (25 total, 2 thin omitted)

### Community 0 - "handle"
Cohesion: 0.05
Nodes (122): GET(), Ctx, PATCH(), Ctx, DELETE(), GET(), PUT(), POST() (+114 more)

### Community 1 - "session.ts"
Cohesion: 0.05
Nodes (46): POST(), schema, POST(), GET(), DeploymentPage(), AppLayout(), PendampinganPage(), PengukuranPage() (+38 more)

### Community 2 - "primitives.tsx"
Cohesion: 0.11
Nodes (32): BulkAction, ConfirmDialog(), Column, TableSelection, Drawer(), TabsAktifSampah(), Modal(), badgeStyles (+24 more)

### Community 3 - "index.ts"
Cohesion: 0.08
Nodes (36): build(), cfg, db, engine, g, schema, AnyTable, updateReturning() (+28 more)

### Community 4 - "Card"
Cohesion: 0.10
Nodes (33): AuditPage(), RekapitulasiPage(), RiwayatPage(), StatistikPage(), ValidasiPage(), Badge(), Card(), PageHeader() (+25 more)

### Community 5 - "PpkbdDashboard.tsx"
Cohesion: 0.13
Nodes (23): DashboardPage(), AreaChartMini(), axisProps, BarChartMini(), CHART, ChartCard(), DonutChart(), Point (+15 more)

### Community 6 - "PengukuranForm.tsx"
Cohesion: 0.10
Nodes (25): PengaturanPage(), Field(), Input(), Select(), formatDateISO(), formatTanggal(), BalitaForm(), save() (+17 more)

### Community 7 - "balita/service.ts"
Cohesion: 0.14
Nodes (28): blindIndex(), decryptPII(), encryptPII(), HMAC_KEY, KEY, assertDesaValid(), BalitaInput, BalitaRow (+20 more)

### Community 8 - "apiFetch"
Cohesion: 0.11
Nodes (22): DesaPage(), useBulkActions(), run(), apiFetch(), DesaList(), doDelete(), doRestore(), reloadAll() (+14 more)

### Community 9 - "deployment/route.ts"
Cohesion: 0.13
Nodes (22): GET(), PUT(), schema, CONFIG_PATH, DbConnection, DbEngine, DeployTarget, getDbConfig() (+14 more)

### Community 10 - "desa/service.ts"
Cohesion: 0.12
Nodes (22): insertReturning(), updateByIdReturning(), main(), paginate(), createDesa(), DesaInput, importDesa(), updateDesa() (+14 more)

### Community 11 - "BalitaDetail.tsx"
Cohesion: 0.11
Nodes (21): dynamic, GET(), tokenOk(), BalitaDetailPage(), maskNik(), maskPhone(), BalitaDetail(), Detail (+13 more)

### Community 12 - "useToast"
Cohesion: 0.10
Nodes (20): Profil(), LoginPage(), Toast, ToastCtx, ToastType, useToast(), inisial(), Profil (+12 more)

### Community 13 - "pengukuran/service.ts"
Cohesion: 0.13
Nodes (24): combine(), searchCond(), softDeleteCond(), hitungUmur(), AuditFilter, listAudit(), searchCond(), listPosyanduOpsi() (+16 more)

### Community 14 - "schema.ts"
Cohesion: 0.12
Nodes (24): active, appSettings, AuditLog, auditLogs, balita, Balita, desa, Desa (+16 more)

### Community 15 - "dashboard/service.ts"
Cohesion: 0.15
Nodes (23): adminStats(), BULAN, countRows(), daily(), DashboardStats, emptyPpkbd(), getDashboardStats(), HARI (+15 more)

### Community 16 - "UserManager.tsx"
Cohesion: 0.14
Nodes (15): KaderPage(), PpkbdPage(), UsersPage(), maskEmail(), DesaOpt, ROLE_LABEL, ROLE_TONE, Row (+7 more)

### Community 17 - "main"
Cohesion: 0.15
Nodes (11): main(), ANCHOR, HasilGizi, hitungStatusGizi(), interp(), LABEL_RISIKO, umurBulan(), hitung() (+3 more)

### Community 18 - "exporter.ts"
Cohesion: 0.19
Nodes (13): downloadBlob(), downloadTemplate(), ExportCol, exportCSV(), exportExcel(), exportPDF(), normHeader(), parseImportFile() (+5 more)

### Community 19 - "DataTable"
Cohesion: 0.17
Nodes (10): LaporanPage(), DataTable(), HeaderCheckbox(), rowId(), AnyRow, DesaOpt, downloadCSV(), Laporan() (+2 more)

### Community 20 - "DataToolbar.tsx"
Cohesion: 0.21
Nodes (10): PendampinganDataPage(), DataToolbar(), onFile(), ImportConfig, Item(), Menu(), ImportField, EXPORT_COLUMNS (+2 more)

### Community 21 - "schema.mysql.ts"
Cohesion: 0.18
Nodes (9): appSettings, auditLogs, balita, desa, notifications, pendampingan, pengukuran, posyandu (+1 more)

### Community 22 - "BalitaList"
Cohesion: 0.31
Nodes (6): BalitaPage(), BalitaList(), doDelete(), doRestore(), reloadAll(), JkBadge()

## Knowledge Gaps
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `apiFetch()` connect `apiFetch` to `primitives.tsx`, `Card`, `PengukuranForm.tsx`, `BalitaDetail.tsx`, `useToast`, `UserManager.tsx`, `DataTable`, `DataToolbar.tsx`, `BalitaList`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Should `handle` be split into smaller, more focused modules?**
  _Cohesion score 0.05058969584109249 - nodes in this community are weakly interconnected._
- **Why does `requireAuth()` connect `handle` to `session.ts`, `deployment/route.ts`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `session.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.051577152600170505 - nodes in this community are weakly interconnected._
- **Why does `handle()` connect `handle` to `session.ts`, `deployment/route.ts`, `BalitaDetail.tsx`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `primitives.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10902255639097744 - nodes in this community are weakly interconnected._
- **Should `index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08 - nodes in this community are weakly interconnected._