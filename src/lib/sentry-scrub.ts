/**
 * PII scrubbing for Sentry events, transactions and breadcrumbs (V16).
 *
 * Pure functions with no Sentry / React Native imports so they can be reasoned
 * about (and exercised) in isolation. Applied in `beforeSend`,
 * `beforeSendTransaction` and `beforeBreadcrumb` in src/lib/sentry.ts.
 *
 * What is removed:
 * - Indian phone numbers (+91 / 91 / bare 10-digit mobiles starting 6-9).
 * - Email addresses.
 * - Values of known personal fields (names, phone, email, address, KYC ids...).
 * - Authorization / cookie / apikey headers and Bearer tokens.
 * - Supabase JWTs (`eyJ...`), refresh/access tokens and `sb_` keys.
 * - One-time codes mentioned in log text ("otp 123456").
 * - Query strings and fragments of every URL (Supabase filters carry ids and
 *   phone numbers; auth deep links carry tokens in the fragment).
 */
import type { Breadcrumb, Event } from "@sentry/react-native";

export const FILTERED = "[Filtered]";

const MAX_DEPTH = 8;

/** Keys whose values are always replaced, wherever they appear. Compared lower-cased. */
const SENSITIVE_KEYS = new Set<string>([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "apikey",
  "api_key",
  "x-api-key",
  "x-client-info",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "provider_token",
  "provider_refresh_token",
  "id_token",
  "token",
  "token_hash",
  "password",
  "new_password",
  "otp",
  "pin",
  "secret",
  "session",
  "phone",
  "phone_number",
  "phonenumber",
  "mobile",
  "email",
  "full_name",
  "fullname",
  "first_name",
  "firstname",
  "last_name",
  "lastname",
  "display_name",
  "displayname",
  "student_name",
  "guardian_name",
  "father_name",
  "mother_name",
  "parent_name",
  "visitor_name",
  "address",
  "permanent_address",
  "date_of_birth",
  "dob",
  "aadhaar",
  "aadhaar_number",
  "pan",
  "pan_number",
  "id_number",
  "document_number",
  "ip_address",
  "http.query",
  "http.fragment",
  "query_string",
]);

/**
 * Plain `name` is personal in app data (breadcrumb data, extras, request bodies)
 * but structural inside Sentry contexts (`os.name`, `app.name`, `sdk.name`), so
 * it is only filtered when the caller asks for it.
 */
const NAME_KEYS = new Set<string>(["name", "username", "user_name"]);

/** Ids Sentry needs intact (hex strings can contain digit runs that look like phones). */
const PRESERVED_KEYS = new Set<string>([
  "event_id",
  "trace_id",
  "span_id",
  "parent_span_id",
  "replay_id",
  "profile_id",
  "release",
  "dist",
  "environment",
  "sdk",
  "debug_meta",
  "stacktrace",
]);

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/**
 * Optional +91/91/0 prefix, then a 10-digit mobile starting 6-9 (optionally
 * split 5+5 by a space or hyphen). Bounded by non-alphanumerics so hex ids and
 * longer digit runs (timestamps) are left alone. No lookbehind (Hermes-safe):
 * the leading boundary char is captured and put back.
 */
const PHONE_RE = /(^|[^0-9A-Za-z])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![0-9A-Za-z])/g;
const JWT_RE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const BEARER_RE = /(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const SUPABASE_KEY_RE = /sb_(?:publishable|secret)_[A-Za-z0-9_-]+/g;
/** `key=value` pairs for token-ish keys appearing outside a URL (e.g. log lines). */
const TOKEN_PAIR_RE =
  /\b(access_token|refresh_token|provider_token|id_token|token_hash|token|code|apikey|otp|password)=([^&\s#"']+)/gi;
/** One-time codes mentioned in free text ("otp 123456", "code: 4821"). */
const OTP_TEXT_RE = /\b(otp|code|pin)(\s*[:=]?\s*)\d{4,8}\b/gi;
/** Any scheme://... URL: keep scheme, host and path; drop query and fragment. */
const URL_QUERY_RE = /\b([a-z][a-z0-9+.-]*:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/gi;

export function scrubString(input: string): string {
  if (input.length === 0) return input;
  return input
    .replace(URL_QUERY_RE, "$1")
    .replace(JWT_RE, FILTERED)
    .replace(BEARER_RE, `$1 ${FILTERED}`)
    .replace(SUPABASE_KEY_RE, FILTERED)
    .replace(TOKEN_PAIR_RE, `$1=${FILTERED}`)
    .replace(OTP_TEXT_RE, `$1$2${FILTERED}`)
    .replace(EMAIL_RE, "[email]")
    .replace(PHONE_RE, "$1[phone]");
}

/** Removes query string and fragment from a URL-ish string (also scrubs the rest). */
export function stripUrlQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return scrubString(cut === -1 ? url : url.slice(0, cut));
}

export type ScrubOptions = {
  /** Also filter plain `name` / `username` keys. Default true. */
  filterNameKeys?: boolean;
};

function isSensitiveKey(key: string, filterNameKeys: boolean): boolean {
  const k = key.toLowerCase();
  if (SENSITIVE_KEYS.has(k)) return true;
  if (filterNameKeys && NAME_KEYS.has(k)) return true;
  return false;
}

function scrubUnknown(value: unknown, depth: number, filterNameKeys: boolean): unknown {
  if (typeof value === "string") return scrubString(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return FILTERED;

  if (Array.isArray(value)) {
    return value.map((item) => scrubUnknown(item, depth + 1, filterNameKeys));
  }

  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (PRESERVED_KEYS.has(key)) {
      out[key] = child;
    } else if (isSensitiveKey(key, filterNameKeys)) {
      out[key] = child === null || child === undefined ? child : FILTERED;
    } else if ((key === "url" || key === "from" || key === "to") && typeof child === "string") {
      out[key] = stripUrlQuery(child);
    } else {
      out[key] = scrubUnknown(child, depth + 1, filterNameKeys);
    }
  }
  return out;
}

/**
 * Deep-scrubs any JSON-like value. Returns a new value of the same shape; the
 * input is not mutated.
 */
export function scrubValue<T>(value: T, options: ScrubOptions = {}): T {
  // The walk preserves shape: objects stay objects, arrays stay arrays, and only
  // leaf strings are replaced by strings, so the result is still a T.
  return scrubUnknown(value, 0, options.filterNameKeys ?? true) as T;
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const next: Breadcrumb = { ...crumb };
  if (typeof next.message === "string") next.message = scrubString(next.message);
  if (next.data) next.data = scrubValue(next.data);
  return next;
}

/** Scrubs an error event or a transaction. Returns a new object; the input is not mutated. */
export function scrubEvent<E extends Event>(event: E): E {
  const next: E = { ...event };

  if (typeof next.message === "string") next.message = scrubString(next.message);
  if (next.logentry) {
    next.logentry = {
      message:
        typeof next.logentry.message === "string"
          ? scrubString(next.logentry.message)
          : next.logentry.message,
      params: next.logentry.params ? scrubValue(next.logentry.params) : next.logentry.params,
    };
  }
  if (typeof next.transaction === "string") next.transaction = stripUrlQuery(next.transaction);

  // Only an opaque id may identify the user; never email / username / IP.
  if (next.user) {
    next.user = next.user.id === undefined ? {} : { id: next.user.id };
  }

  if (next.request) {
    const req = { ...next.request };
    if (typeof req.url === "string") req.url = stripUrlQuery(req.url);
    delete req.query_string;
    delete req.cookies;
    delete req.env;
    if (req.headers) req.headers = scrubValue(req.headers);
    if (req.data !== undefined) req.data = scrubValue(req.data);
    next.request = req;
  }

  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((ex) => ({
        ...ex,
        value: typeof ex.value === "string" ? scrubString(ex.value) : ex.value,
      })),
    };
  }

  if (next.breadcrumbs) next.breadcrumbs = next.breadcrumbs.map((b) => scrubBreadcrumb(b));
  if (next.extra) next.extra = scrubValue(next.extra);
  if (next.tags) next.tags = scrubValue(next.tags);

  if (next.contexts) {
    // Structural `name` keys (os.name, app.name) stay; personal fields still go.
    const contexts = scrubValue(next.contexts, { filterNameKeys: false });
    // A device's user-given name ("Asha's iPhone") is personal.
    if (contexts.device) {
      const { name: _deviceName, ...device } = contexts.device;
      contexts.device = device;
    }
    next.contexts = contexts;
  }

  if (next.spans) {
    next.spans = next.spans.map((span) => ({
      ...span,
      description:
        typeof span.description === "string" ? scrubString(span.description) : span.description,
      data: scrubValue(span.data),
    }));
  }

  return next;
}
