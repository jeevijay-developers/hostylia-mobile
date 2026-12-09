/**
 * Student Notices rules: a pure port of web
 * `src/components/student/notices/notice-display.ts` (priority, category,
 * search, recency groups, the "Pinned urgent" rule and the expiry label),
 * plus the mobile read/unread rule. No React, no Supabase: the screens and
 * the logic tests share it.
 *
 * Values mirror the live `notices` CHECK constraints:
 *   priority  NORMAL | IMPORTANT | URGENT
 *   category  GENERAL | MESS | MAINTENANCE | ACADEMIC | FACILITIES | EVENT | EMERGENCY
 *
 * Calendar days are the PROPERTY's (plan D6; web uses IST): every function
 * that needs a day takes a `dayKey(ms)` that returns "YYYY-MM-DD" on the
 * property clock (`propertyDateKey(new Date(ms), tz)`).
 */

export interface StudentNotice {
  id: string;
  title: string;
  body: string;
  priority: string;
  category: string;
  audience_type: string;
  created_at: string;
  published_at: string | null;
  expires_at: string | null;
}

/** Audiences a student sees (web STUDENT_AUDIENCES), plus CUSTOM when they are a recipient. */
export const STUDENT_NOTICE_AUDIENCES = ["ALL", "STUDENTS"] as const;

/** Web loads at most 50 notices and filters client-side. */
export const NOTICE_FEED_LIMIT = 50;

// ─── Priority ───────────────────────────────────────────────────────────────

export type NoticePriority = "URGENT" | "IMPORTANT" | "NORMAL";
export type NoticeFilter = "ALL" | NoticePriority;
export const NOTICE_FILTERS: readonly NoticeFilter[] = ["ALL", "URGENT", "IMPORTANT", "NORMAL"];

/** Unknown values (not possible under the CHECK constraint) read as Normal. */
export function noticePriority(value: string): NoticePriority {
  return value === "URGENT" || value === "IMPORTANT" ? value : "NORMAL";
}

export function countByPriority(notices: readonly StudentNotice[]): Record<NoticeFilter, number> {
  const counts: Record<NoticeFilter, number> = { ALL: notices.length, URGENT: 0, IMPORTANT: 0, NORMAL: 0 };
  for (const n of notices) counts[noticePriority(n.priority)] += 1;
  return counts;
}

// ─── Category ───────────────────────────────────────────────────────────────

export type NoticeCategory = "MESS" | "MAINTENANCE" | "ACADEMIC" | "FACILITIES" | "EVENT" | "EMERGENCY";
const CATEGORIES: readonly NoticeCategory[] = ["MESS", "MAINTENANCE", "ACADEMIC", "FACILITIES", "EVENT", "EMERGENCY"];

/** GENERAL is the column default (every uncategorised notice), so it carries no chip (web). */
export function noticeCategory(value: string | null | undefined): NoticeCategory | null {
  return CATEGORIES.find((c) => c === value) ?? null;
}

// ─── Time ───────────────────────────────────────────────────────────────────

/** When the notice went out: published_at (always set on PUBLISHED rows), else created_at. */
export function noticeTime(n: Pick<StudentNotice, "published_at" | "created_at">): string {
  return n.published_at ?? n.created_at;
}

export function toMs(value: string | null | undefined): number {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** Still shown: no expiry, or an expiry in the future (the expiry job only runs every 5 minutes). */
export function isNoticeActive(n: Pick<StudentNotice, "expires_at">, now: number): boolean {
  return !n.expires_at || toMs(n.expires_at) > now;
}

export type DayKeyOf = (ms: number) => string;

function keyToDayNumber(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000;
}

/** Whole property-calendar days from `a` to `b` (b − a). */
export function dayDiff(a: number, b: number, dayKey: DayKeyOf): number {
  return Math.round(keyToDayNumber(dayKey(b)) - keyToDayNumber(dayKey(a)));
}

/** How soon an expiry reads as time-sensitive (web: 48 h). */
export const EXPIRES_SOON_MS = 48 * 60 * 60 * 1000;

export interface ExpiryInfo {
  iso: string;
  /** 0 = today, 1 = tomorrow, otherwise a date. */
  days: number;
  isSoon: boolean;
  isSameYear: boolean;
}

/** Null when the notice has no expiry (web `expiryLabel`, wording left to i18n). */
export function expiryInfo(n: Pick<StudentNotice, "expires_at">, now: number, dayKey: DayKeyOf): ExpiryInfo | null {
  if (!n.expires_at) return null;
  const ms = toMs(n.expires_at);
  if (!ms) return null;
  return {
    iso: n.expires_at,
    days: dayDiff(now, ms, dayKey),
    isSoon: ms - now <= EXPIRES_SOON_MS,
    isSameYear: dayKey(ms).slice(0, 4) === dayKey(now).slice(0, 4),
  };
}

// ─── Search + grouping ──────────────────────────────────────────────────────

export function matchesNoticeSearch(n: Pick<StudentNotice, "title" | "body">, query: string): boolean {
  const q = query.trim().toLocaleLowerCase("en-IN");
  if (!q) return true;
  return n.title.toLocaleLowerCase("en-IN").includes(q) || n.body.toLocaleLowerCase("en-IN").includes(q);
}

export type NoticeGroupKey = "pinned" | "today" | "week" | "earlier";

export interface NoticeGroup {
  key: NoticeGroupKey;
  notices: StudentNotice[];
}

/** How long an urgent notice stays pinned after publishing / before its expiry (web: 7 days). */
export const PIN_WINDOW_DAYS = 7;
const PIN_WINDOW_MS = PIN_WINDOW_DAYS * 86_400_000;

/**
 * Pinned = URGENT and still time-relevant: published within the last 7
 * property days, or its expiry falls within the next 7 days. Any other urgent
 * notice falls back into its recency group (web `isPinnedNotice`).
 */
export function isPinnedNotice(n: StudentNotice, now: number, dayKey: DayKeyOf): boolean {
  if (noticePriority(n.priority) !== "URGENT") return false;
  if (dayDiff(toMs(noticeTime(n)), now, dayKey) < PIN_WINDOW_DAYS) return true;
  if (!n.expires_at) return false;
  const untilExpiry = toMs(n.expires_at) - now;
  return untilExpiry > 0 && untilExpiry <= PIN_WINDOW_MS;
}

/** Newest first. */
export function sortNotices(notices: readonly StudentNotice[]): StudentNotice[] {
  return [...notices].sort((a, b) => toMs(noticeTime(b)) - toMs(noticeTime(a)));
}

/**
 * Newest first, grouped by property-calendar recency: Today, This week (the
 * previous 6 days), Earlier. With `pinUrgent` (the "All" filter), live urgent
 * notices are lifted into "Pinned urgent" at the top. Empty groups are dropped.
 */
export function groupNotices(
  notices: readonly StudentNotice[],
  now: number,
  pinUrgent: boolean,
  dayKey: DayKeyOf,
): NoticeGroup[] {
  const buckets: Record<NoticeGroupKey, StudentNotice[]> = { pinned: [], today: [], week: [], earlier: [] };
  for (const n of sortNotices(notices)) {
    if (pinUrgent && isPinnedNotice(n, now, dayKey)) {
      buckets.pinned.push(n);
      continue;
    }
    const days = dayDiff(toMs(noticeTime(n)), now, dayKey);
    if (days <= 0) buckets.today.push(n);
    else if (days < 7) buckets.week.push(n);
    else buckets.earlier.push(n);
  }
  return (["pinned", "today", "week", "earlier"] as const)
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, notices: buckets[key] }));
}

/**
 * Home preview (web NoticeBoardSection shows the newest 4): live urgent pins
 * first, then the rest newest first.
 */
export function homeNotices(
  notices: readonly StudentNotice[],
  now: number,
  dayKey: DayKeyOf,
  limit = 4,
): StudentNotice[] {
  return groupNotices(notices, now, true, dayKey)
    .flatMap((g) => g.notices)
    .slice(0, limit);
}

// ─── Read state (mobile) ────────────────────────────────────────────────────

/**
 * The database has no per-user notice read state (web has none either), and
 * NOTICE_BROADCAST notifications carry no notice id. So "unread" is device
 * state: a notice is new when it went out after the `baseline` and has not
 * been opened. The baseline starts a week back on first use, and "Mark all
 * as read" moves it to now.
 */
export interface NoticeReadScope {
  /** ISO instant: notices published at or before it count as read. */
  baseline: string;
  /** Ids opened since the baseline (newest last, capped). */
  read: readonly string[];
}

export const READ_IDS_CAP = 300;
export const INITIAL_BASELINE_DAYS = 7;

export function initialReadScope(now: number): NoticeReadScope {
  return { baseline: new Date(now - INITIAL_BASELINE_DAYS * 86_400_000).toISOString(), read: [] };
}

export function isNoticeUnread(n: Pick<StudentNotice, "id" | "published_at" | "created_at">, scope: NoticeReadScope): boolean {
  return toMs(noticeTime(n)) > toMs(scope.baseline) && !scope.read.includes(n.id);
}

export function markNoticeRead(scope: NoticeReadScope, id: string): NoticeReadScope {
  if (scope.read.includes(id)) return scope;
  const read = [...scope.read, id];
  return { baseline: scope.baseline, read: read.slice(Math.max(0, read.length - READ_IDS_CAP)) };
}

export function markAllNoticesRead(now: number): NoticeReadScope {
  return { baseline: new Date(now).toISOString(), read: [] };
}

export function unreadCount(notices: readonly StudentNotice[], scope: NoticeReadScope): number {
  return notices.filter((n) => isNoticeUnread(n, scope)).length;
}
