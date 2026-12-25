// The three pages people see: the question "may this app in?", the list of
// connected apps, and short messages. Plain HTML without scripts, so they work
// the same in every project and nothing on them can be changed from outside.

import type { Door, Kind, McpApp, Person } from "./types";
import type { ConnectionItem } from "./store";

const esc = (v: unknown): string => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const TEXT = {
  id: {
    ask: (app: string, site: string) => `Izinkan “${app}” membuka ${site}?`,
    askAdmin: (app: string, site: string) => `Beri “${app}” akses admin ${site}?`,
    adminNote: "Ini akses administrator. Aplikasi itu bisa membuka data semua pengguna, bukan hanya milikmu.",
    may: "Yang boleh dilakukan",
    read: "Membaca data",
    write: "Menambah dan mengubah data",
    writeNote: "Matikan kalau aplikasinya cukup membaca.",
    never: "Password dan kunci rahasia tidak pernah dikirim.",
    from: "Meminta dari",
    local: "Aplikasi di komputermu",
    localNote: "Lanjutkan hanya kalau kamu sendiri yang baru saja menyambungkannya.",
    remoteNote: "Nama aplikasi ditulis sendiri oleh pembuatnya. Pastikan kamu mengenal alamat di atas.",
    as: "Masuk sebagai",
    after: "Data yang dibaca akan dikirim ke aplikasi itu dan mengikuti aturan privasinya. Kamu bisa memutusnya kapan saja di",
    connections: "Aplikasi tersambung",
    allow: "Izinkan",
    refuse: "Tolak",
    title: "Sambungkan AI",
    lead: (site: string) => `Pakai Claude, ChatGPT, atau aplikasi AI lain untuk bekerja langsung dengan data ${site}-mu.`,
    address: "Alamat untukmu",
    addressAdmin: "Alamat admin",
    addressAdminNote: "Terpisah dari alamat biasa, dan perlu izin sendiri.",
    how: "Cara menyambungkan",
    steps: ["Buka pengaturan konektor di aplikasi AI-mu. Di Claude: Settings, Connectors, Add custom connector.", "Tempel alamat di atas.", "Masuk ke akunmu, lalu tekan Izinkan."],
    code: "Di Claude Code, jalankan:",
    none: "Belum ada aplikasi yang tersambung.",
    canWrite: "Baca dan tulis",
    readOnly: "Hanya baca",
    admin: "Admin",
    used: "terakhir dipakai",
    since: "disambungkan",
    cut: "Putuskan",
    home: "Kembali",
    login: "Masuk",
    retry: "Saya sudah masuk, lanjutkan",
    again: "Coba lagi",
    back: "Kembali ke aplikasi",
    messages: {
      signin: ["Masuk dulu", "Sebuah aplikasi AI ingin tersambung ke akunmu. Setelah masuk, kamu akan melihat siapa yang meminta dan boleh menolaknya."],
      unknown_app: ["Aplikasi ini tidak dikenal", "Hapus sambungannya di aplikasi AI-mu, lalu tambahkan lagi dari awal."],
      bad_return_address: ["Alamat kembalinya tidak cocok", "Permintaan ini mengarah ke alamat yang tidak didaftarkan aplikasinya, jadi dihentikan supaya datamu aman."],
      bad_request: ["Permintaannya tidak lengkap", "Coba sambungkan lagi dari aplikasi AI-mu."],
      not_active: ["Sambungan AI belum aktif", "Fitur ini belum dinyalakan di situs ini."],
      not_admin: ["Akun ini bukan admin", "Alamat ini hanya untuk administrator. Pakai alamat biasa, atau masuk dengan akun admin."],
      too_many: ["Terlalu banyak percobaan", "Tunggu satu menit, lalu coba lagi."],
      expired: ["Halaman ini sudah kedaluwarsa", "Belum ada yang diizinkan. Mulai lagi dari aplikasi AI-mu."],
      done: ["Sudah tersambung", "Kamu dibawa kembali ke aplikasimu. Kalau tidak pindah sendiri, tekan tombol ini."],
      refused: ["Tidak jadi disambungkan", "Aplikasi itu tidak mendapat akses apa pun."],
      failed: ["Sedang ada gangguan", "Permintaanmu belum diproses dan belum ada yang diizinkan. Coba lagi sebentar lagi."],
    },
  },
  en: {
    ask: (app: string, site: string) => `Let “${app}” open your ${site}?`,
    askAdmin: (app: string, site: string) => `Give “${app}” admin access to ${site}?`,
    adminNote: "This is administrator access. The app can open the data of every user, not only yours.",
    may: "What it may do",
    read: "Read data",
    write: "Add and change data",
    writeNote: "Turn this off when reading is enough.",
    never: "Passwords and secret keys are never sent.",
    from: "Asked from",
    local: "An app on your computer",
    localNote: "Only continue when you have just connected it yourself.",
    remoteNote: "The app chose this name itself. Make sure you know the address above.",
    as: "Signed in as",
    after: "What it reads is sent to that app and follows its privacy rules. You can cut it off at any time under",
    connections: "Connected apps",
    allow: "Allow",
    refuse: "Refuse",
    title: "Connect your AI",
    lead: (site: string) => `Use Claude, ChatGPT or another AI app to work with your ${site} data.`,
    address: "Your address",
    addressAdmin: "Admin address",
    addressAdminNote: "Separate from the normal address, with a permission of its own.",
    how: "How to connect",
    steps: ["Open the connector settings of your AI app. In Claude: Settings, Connectors, Add custom connector.", "Paste the address above.", "Sign in to your account and press Allow."],
    code: "In Claude Code, run:",
    none: "No apps are connected yet.",
    canWrite: "Read and write",
    readOnly: "Read only",
    admin: "Admin",
    used: "last used",
    since: "connected",
    cut: "Disconnect",
    home: "Back",
    login: "Sign in",
    retry: "I have signed in, continue",
    again: "Try again",
    back: "Back to the app",
    messages: {
      signin: ["Sign in first", "An AI app wants to connect to your account. After signing in you will see who is asking, and you can refuse."],
      unknown_app: ["This app is not known", "Remove the connection in your AI app and add it again."],
      bad_return_address: ["The return address does not match", "This request points to an address the app did not register, so it was stopped to keep your data safe."],
      bad_request: ["The request is not complete", "Try to connect again from your AI app."],
      not_active: ["Connecting AI apps is not active yet", "This has not been switched on for this site."],
      not_admin: ["This account is not an administrator", "This address is only for administrators. Use the normal address, or sign in with an admin account."],
      too_many: ["Too many attempts", "Wait a minute and try again."],
      expired: ["This page has expired", "Nothing was allowed. Start again from your AI app."],
      done: ["Connected", "You are being taken back to your app. If nothing happens, press this button."],
      refused: ["Not connected", "The app did not get any access."],
      failed: ["Something went wrong", "Your request was not processed and nothing was allowed. Try again in a moment."],
    },
  },
} as const;

export type Reason = keyof (typeof TEXT)["id"]["messages"];
type AnyApp = Pick<McpApp<Person>, "key" | "name" | "lang" | "accent" | "homeUrl" | "modules">;

const CSS = `
:root{color-scheme:light dark;--bg:#f4f4f2;--card:#fff;--ink:#1b1b19;--soft:#5f5f59;--line:#e0e0db;--warn:#8a4b00;--warnbg:#fff3df}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--card:#1f1f1d;--ink:#f0f0ec;--soft:#a9a9a1;--line:#363632;--warn:#ffc276;--warnbg:#33260f}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px 16px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:30rem;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:28px 24px}
.site{margin:0 0 18px;color:var(--soft);font-size:14px}
h1{margin:0;font-size:22px;line-height:1.3;text-wrap:balance;overflow-wrap:anywhere}
h2{margin:26px 0 8px;font-size:15px}
p{margin:10px 0 0}
.soft{color:var(--soft);font-size:14px}
.warn{margin-top:16px;padding:12px 14px;border-radius:10px;background:var(--warnbg);color:var(--warn);font-size:14px}
.box{margin-top:16px;border:1px solid var(--line);border-radius:10px}
.box>*{padding:12px 14px;margin:0;display:block}
.box>*+*{border-top:1px solid var(--line)}
.box .soft{display:block;margin-top:2px}
.box strong{overflow-wrap:anywhere}
label.pick{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
label.pick input{width:20px;height:20px;margin:2px 0 0;flex:none;accent-color:var(--accent)}
code{display:block;margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere;user-select:all}
ol{margin:0;padding-left:20px}li+li{margin-top:6px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:22px}
/* The buttons wake up a moment after the mouse arrives: a page that lures into a double click cannot press them. */
@media (hover:hover){.row{position:relative}.row::after{content:"";position:absolute;inset:0;transition:visibility 0s .5s}.row:hover::after{visibility:hidden}}
.one{margin-top:22px;display:grid;gap:10px}
button,a.btn{display:block;width:100%;min-height:46px;padding:11px 16px;border-radius:10px;border:1px solid var(--line);background:transparent;color:inherit;font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer}
button.main,a.main{background:var(--accent);border-color:var(--accent);color:var(--onaccent)}
button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.item{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.item form{margin:0}.item button{min-height:38px;padding:7px 14px;font-size:14px}
a{color:inherit}`;

/** Black or white text on the accent colour, whichever is easier to read. */
function onAccent(hex: string): string {
  const light = (from: number): number => {
    const c = parseInt(hex.slice(from, from + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * light(1) + 0.7152 * light(3) + 0.0722 * light(5) > 0.179 ? "#111" : "#fff";
}

function page(app: AnyApp, title: string, body: string, head = ""): string {
  const accent = /^#[0-9a-f]{6}$/i.test(app.accent ?? "") ? (app.accent as string) : "#1f5fbf";
  return `<!DOCTYPE html><html lang="${app.lang ?? "id"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · ${esc(app.name)}</title>${head}<style>:root{--accent:${accent};--onaccent:${onAccent(accent)}}${CSS}</style></head><body><main><p class="site">${esc(app.name)}</p>${body}</main></body></html>`;
}

export function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    },
  });
}

export function messagePage(app: AnyApp, reason: Reason, o: { login?: string | undefined; retry?: string | undefined; backTo?: string | undefined; go?: boolean } = {}): string {
  const t = TEXT[app.lang ?? "id"];
  const [title, text] = t.messages[reason];
  const buttons = [
    o.login ? `<a class="btn main" href="${esc(o.login)}">${t.login}</a>` : "",
    o.retry ? `<a class="btn" href="${esc(o.retry)}">${reason === "signin" ? t.retry : t.again}</a>` : "",
    o.backTo ? `<a class="btn${o.login ? "" : " main"}" href="${esc(o.backTo)}">${t.back}</a>` : "",
  ].join("");
  return page(app, title, `<h1>${title}</h1><p>${text}</p>${buttons ? `<div class="one">${buttons}</div>` : ""}`, o.go && o.backTo ? `<meta http-equiv="refresh" content="0;url=${esc(o.backTo)}">` : "");
}

export interface Question {
  ask: string;
  door: Door;
  app: { name: string; host: string; local: boolean };
  asksToWrite: boolean;
  account: { name: string; email: string | null; role: string };
}

export function consentPage<P extends Person>(app: McpApp<P>, q: Question, action: string, person: P): string {
  const t = TEXT[app.lang ?? "id"];
  const admin = q.door === "admin";
  const title = admin ? t.askAdmin(q.app.name, app.name) : t.ask(q.app.name, app.name);
  // Only what this person gets: a module they have no tool of is not promised.
  const used = (kinds: (k: Kind) => boolean) => {
    const keys = new Set(app.ops[q.door].filter((o) => kinds(o.kind) && (!o.may || o.may(person))).map((o) => o.module));
    return app.modules.filter((m) => keys.has(m.key)).map((m) => esc(m.title)).join(", ");
  };
  const writes = used((k) => k !== "read");
  return page(
    app,
    title,
    `<h1>${esc(title)}</h1>
${admin ? `<p class="warn">${t.adminNote}</p>` : ""}
<div class="box"><p><span class="soft">${t.from}</span><strong>${q.app.local ? t.local : esc(q.app.host)}</strong><span class="soft">${q.app.local ? t.localNote : t.remoteNote}</span></p></div>
<form method="post" action="${esc(action)}">
<input type="hidden" name="ask" value="${esc(q.ask)}">
<h2>${t.may}</h2>
<div class="box"><p>${t.read}<span class="soft">${used((k) => k === "read")}</span></p>
${q.asksToWrite && writes ? `<label class="pick"><input type="checkbox" name="write" value="yes"${admin ? "" : " checked"}><span>${t.write}<span class="soft">${writes}. ${t.writeNote}</span></span></label>` : ""}</div>
<p class="soft">${t.never}</p>
<div class="row"><button name="answer" value="refuse">${t.refuse}</button><button class="main" name="answer" value="allow">${t.allow}</button></div>
</form>
<p class="soft">${t.as} <strong>${esc(q.account.email ?? q.account.name)}</strong> (${esc(q.account.role)}). ${t.after} <a href="${esc(action.replace(/\/oauth\/authorize$/, "/connections"))}">${t.connections}</a>.</p>`,
  );
}

export function connectionsPage(
  app: AnyApp,
  d: { ready: boolean; addresses: { user: string; admin: string | null }; connections: (ConnectionItem & { canWrite: boolean })[] },
  action: string,
): string {
  const t = TEXT[app.lang ?? "id"];
  if (!d.ready) return messagePage(app, "not_active", {});
  const when = (ms: number) => new Date(ms).toLocaleDateString(app.lang === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
  const items = d.connections
    .map(
      (c) =>
        `<div class="item"><span><strong>${esc(c.name)}</strong>${c.door === "admin" ? ` (${t.admin})` : ""}<span class="soft">${esc(c.host)} · ${c.canWrite ? t.canWrite : t.readOnly} · ${c.lastUsedAt ? `${t.used} ${when(c.lastUsedAt)}` : `${t.since} ${when(c.createdAt)}`}</span></span><form method="post" action="${esc(action)}"><button name="disconnect" value="${esc(c.id)}">${t.cut}</button></form></div>`,
    )
    .join("");
  return page(
    app,
    t.title,
    `<h1>${t.title}</h1><p>${esc(t.lead(app.name))}</p>
<h2>${t.address}</h2><code>${esc(d.addresses.user)}</code>
${d.addresses.admin ? `<h2>${t.addressAdmin}</h2><p class="soft">${t.addressAdminNote}</p><code>${esc(d.addresses.admin)}</code>` : ""}
<h2>${t.how}</h2><ol>${t.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
<p class="soft">${t.code}</p><code>claude mcp add --transport http ${esc(app.key)} ${esc(d.addresses.user)}</code>
${d.addresses.admin ? `<code>claude mcp add --transport http ${esc(app.key)}-admin ${esc(d.addresses.admin)}</code>` : ""}
<h2>${t.connections}</h2>${items ? `<div class="box">${items}</div>` : `<p class="soft">${t.none}</p>`}
${app.homeUrl ? `<div class="one"><a class="btn" href="${esc(app.homeUrl)}">${t.home}</a></div>` : ""}`,
  );
}
