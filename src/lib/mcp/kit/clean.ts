// What may leave in an answer, an error text or the audit table: no secrets, no
// empty fields, no files as text.
//
// A secret is known by the name of its field, as databases name them
// (password_hash, apiKeyEnc, recovery_codes), and by the shape of its value (a
// private key, a bcrypt hash). When a harmless field has such a name, list it in
// `openKeys` of the app; when a secret has none, list it in `secretKeys`.

export interface Names {
  /** Also a secret in this app. */
  secret?: RegExp | undefined;
  /** No secret in this app, though it sounds like one. */
  open?: RegExp | undefined;
}

const set = (words: string): ReadonlySet<string> => new Set(words.split(" "));

/** A secret wherever the word stands in the name. */
const ALWAYS = set("password passwords passwd passphrase passcode pwd sandi secret secrets credential credentials creds mnemonic totp cvv cvc jwt salt pem");
/** A secret when the name ends with it. */
const LAST = set("pass pin otp token tokens cookie cookies authorization auth enc hash");
/** Which keys and codes open something: api_key, recovery_codes. A sort_key or a course_code does not. */
const KEYS = set("api private secret access server client encryption signing auth session webhook hashed master hmac bearer openai anthropic gemini google deepseek stripe midtrans xendit tripay fal smtp");
const CODES = set("backup recovery verification verify verif confirmation reset otp mfa twofa 2fa device magic activation login access auth");
/** The name only tells something about a secret: token_expires_at, api_key_id. */
const ABOUT = set("id ids at on by until count counts total expires expiry expired expiration hint last4 type kind status state name label title enabled required set length limit usage used cost price version source scope scopes policy strength reason note notes provider url");
const SCRAMBLED = /^(encrypted|cipher|ciphertext)$/;
/** Hashes of contents are checksums. */
const CONTENT = set("document doc file files content contents tx transaction block image photo data body row record chain prev previous commit source text url page prompt input output asset media version signature payload evidence");
/** Written as one word, as PostgreSQL does with a name that was not quoted. */
const GLUED = /^(?:(?:api|secret|private|access|server|client)(?:key|token)|(?:refresh|auth|session|reset|csrf|bearer)token|\w*password(?:hash|salt)?|\w+secret)s?$/;
/** What may stand behind the secret itself: recovery_codes_json, token_sha256. */
const FORMS = /^(?:json|data|value|raw|text|plain|header|config|b64|base64|hex|sha256|md5|digest)$/;

const words = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

function sounds(name: string): "always" | "last" | null {
  let w = words(name);
  if (w.some((x) => SCRAMBLED.test(x))) return /^(id|at|by|type|status)$/.test(w[w.length - 1] ?? "") ? null : "always";
  if (/(^|_)(webhook_url|(database|db|direct|postgres|mysql|redis|mongo|mongodb|connection)_(url|uri|string|dsn))$/.test(w.join("_"))) return "always";
  if (w.length > 1 && FORMS.test(w[w.length - 1] ?? "")) w = w.slice(0, -1);
  const last = w[w.length - 1] ?? "";
  if (ABOUT.has(last) || /^(public|is|has|must|can|should|needs|use|uses|allow|allows)$/.test(w[0] ?? "")) return null;
  if (w.some((x) => ALWAYS.has(x) || GLUED.test(x)) || last === "verifier") return "always";
  if (last === "hash" && w.some((x) => CONTENT.has(x))) return null;
  if (LAST.has(last)) return "last";
  const before = w.slice(0, -1);
  if (/^keys?$/.test(last) && (before.some((x) => KEYS.has(x)) || before.join("_").endsWith("service_role"))) return "always";
  return /^codes?$/.test(last) && before.some((x) => CODES.has(x)) ? "always" : null;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const looksRandom = (v: string, min: number): boolean => v.length >= min && /^[\w.+/=~-]+$/.test(v) && /\d/.test(v) && /[a-z]/i.test(v) && !UUID.test(v);

/** `look`: leave the field in, but be strict with what stands inside. */
function verdict(name: string, v: unknown, names: Names, inside: boolean): "keep" | "look" | "drop" {
  if (v === null || v === undefined || v === "" || typeof v === "boolean" || v instanceof Date || names.open?.test(name)) return "keep";
  if (names.secret?.test(name)) return "drop";
  const last = words(name).pop() ?? "";
  if (typeof v === "number" || typeof v === "bigint") return /^(password|passcode|pin|otp|totp|cvv|cvc)$/.test(last) ? "drop" : "keep";
  const kind = sounds(name);
  if (typeof v === "string") {
    // An app that shows ****1234 itself has already hidden it, and "tokens": "1200" is a number.
    if (kind) return /\*{3}|•{3}/.test(v) || (/^\d+$/.test(v) && /token/i.test(name) && /tokens|total|sisa|jumlah|max|used/i.test(name)) ? "keep" : "drop";
    if (inside && (/^(value|val|key|code|data|raw|text)$/.test(last) || looksRandom(v, 16))) return "drop";
    return /^keys?$/i.test(name) && /^[\w-]+$/.test(v) && looksRandom(v, 32) ? "drop" : "keep";
  }
  if (!kind) return inside ? "look" : "keep";
  if (Array.isArray(v)) return v.every((x) => typeof x === "object" && x !== null) ? "look" : "drop";
  return kind === "always" ? "drop" : "look";
}

/** Secrets that show in the value, whatever the field is called. */
const SHAPES = new RegExp(
  [
    /\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}/,
    /\$argon2\w{1,2}\$[^\s"'<]{20,}/,
    /\b(?:sk|rk)[-_](?:live|test|proj|ant|or|svcacct)[-_][\w-]{16,}/,
    /\bsk-[A-Za-z0-9]{32,}/,
    /\b(?:gh[pousr]_\w{36,}|github_pat_\w{40,}|xox[abprs]-[\w-]{10,}|AIza[\w-]{35}|AKIA[0-9A-Z]{16}\b|mcp-(?:at|rt|code)-[\w-]{40,})/,
    // A JWT, but not the one in a signed download link.
    /(?<![\w=.-])eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/,
    /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )?PRIVATE KEY-----|$)/,
    /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|smtps?):\/\/[^\s:/@"']*:[^\s@"']+@[^\s"'<]+/,
  ]
    .map((r) => r.source)
    .join("|"),
  "g",
);

interface Way {
  names: Names;
  /** False inside JSON that is kept as text: there only secrets go, nothing else changes. */
  tidy: boolean;
  removed: number;
}

function walk(value: unknown, way: Way, depth: number, inside: boolean): unknown {
  if (value === null || value === undefined) return way.tidy ? undefined : value;
  if (typeof value === "bigint") return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  if (typeof value === "string") return way.tidy ? cleanText(value, way.names) : value;
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (typeof value !== "object") return value;
  if (depth > 12) return "[…]";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) return `[file, ${value.byteLength} bytes]`;
  if (Array.isArray(value)) return value.map((v) => walk(v, way, depth + 1, inside) ?? null);
  if (value instanceof Map) return walk(Object.fromEntries(value), way, depth + 1, inside);
  if (value instanceof Set) return walk([...value], way, depth + 1, inside);
  const own = value as { toJSON?: () => unknown };
  if (typeof own.toJSON === "function") return walk(own.toJSON(), way, depth + 1, inside);

  const entries = Object.entries(value);
  // Settings kept as rows: { key: "SMTP_PASS", value: "…" }.
  const named = entries.some(([k, v]) => typeof v === "string" && v.length < 100 && /^(name|slug|(\w+_)?key|(\w+)?Key)$/.test(k) && verdict(v, "x", way.names, false) === "drop");
  const out: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    const what = named && /(^|_)(value|val)$/i.test(k) && typeof v !== "boolean" ? "drop" : verdict(k, v, way.names, inside);
    if (what === "drop") {
      way.removed += 1;
      continue;
    }
    const kept = walk(v, way, depth + 1, what === "look");
    if (kept !== undefined && !(way.tidy && kept === "")) out[k] = kept;
  }
  return out;
}

export const clean = (value: unknown, names: Names = {}): unknown => walk(value, { names, tidy: true, removed: 0 }, 0, false);

/** Text stays as it is, but for the secrets in it. */
export function cleanText(text: string, names: Names = {}): string {
  if (text.length > 500 && /^data:[\w/+.-]+;base64,/.test(text)) return `[file, ${text.length} characters]`;
  let kept = text;
  if (/^\s*[[{]/.test(text)) {
    try {
      const way: Way = { names, tidy: false, removed: 0 };
      const value = walk(JSON.parse(text), way, 0, false);
      if (way.removed) kept = JSON.stringify(value);
    } catch {
      // Ordinary text that starts with a bracket.
    }
  }
  return kept.replace(SHAPES, "[hidden]");
}
