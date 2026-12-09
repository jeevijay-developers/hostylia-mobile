/**
 * Student complaints: pure rules, ported from web
 * `src/components/student/complaints/{complaint-status,complaint-priority,
 * complaint-category,complaint-format,create-complaint}.ts`,
 * `details/ComplaintStatusTimeline.tsx` (buildComplaintTimeline) and
 * `my/my-complaints-filters.ts`. No React, no Supabase: reusable by the
 * Phase 3 staff detail and the Phase 5 parent complaints.
 *
 * Database facts these mirror (checked live 2026-12-07):
 * - `fn_complaint_lifecycle`: RESOLVED sets `reopen_until = resolved_at + 48 h`.
 * - `fn_complaints_guard_self_update` + `fn_complaint_validate_status_transition`:
 *   a student may only reopen their own RESOLVED complaint while
 *   now() <= reopen_until (CLOSED → REOPENED needs the Admin override), and
 *   never cancel / close / resolve. So the app offers no cancel or withdraw.
 * - Priority is never chosen in the app (CMP1, owner decision 2026-12-09):
 *   the insert sends none and the database sets it (with CMP1,
 *   `fn_complaint_classify_priority` from the title + description with the
 *   category default as the baseline; before it, the column default MEDIUM
 *   becomes the category default in `fn_complaint_set_sla_due`).
 * - A raised complaint's content (title, description, category, priority,
 *   place, anonymity) never changes for anyone (`trg_complaints_immutable_content`,
 *   42501 COMPLAINT_IMMUTABLE); there is no edit UI anywhere.
 */
import type { TFunction } from "i18next";
import {
  Ban,
  BedDouble,
  Brush,
  CircleCheck,
  CircleCheckBig,
  CircleDot,
  CircleHelp,
  Clock,
  Droplet,
  Ellipsis,
  LayoutGrid,
  MessageCircleQuestion,
  RotateCcw,
  ShieldCheck,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Thermometer,
  UserCheck,
  Utensils,
  WashingMachine,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react-native";

import type { TimelineStep } from "@/design/Timeline";
import type { ComplaintPriority } from "@/schemas/complaint";
import type { StatusTone } from "@/theme/status";

// ─── Rows ────────────────────────────────────────────────────────────────────

/** Columns read from `v_complaints_feed` (security_invoker; RLS = the student's own). */
export const STUDENT_COMPLAINT_COLUMNS =
  "id, tenant_id, property_id, block_id, room_id, bed_id, student_id, category_id, complaint_number, title, description, priority, status, assigned_at, sla_due_at, sla_breached_at, resolved_at, resolved_by, closed_at, resolution_summary, rating, rating_comment, reopen_until, is_anonymous, created_at, updated_at, room_number, block_name, category_name";

/** One of the student's complaints (the view's nullable columns resolved). */
export interface StudentComplaint {
  id: string;
  tenant_id: string;
  property_id: string;
  block_id: string | null;
  room_id: string | null;
  bed_id: string | null;
  student_id: string;
  category_id: string | null;
  complaint_number: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  assigned_at: string | null;
  sla_due_at: string | null;
  sla_breached_at: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  closed_at: string | null;
  resolution_summary: string | null;
  rating: number | null;
  rating_comment: string | null;
  reopen_until: string | null;
  is_anonymous: boolean;
  created_at: string;
  updated_at: string;
  room_number: string | null;
  block_name: string | null;
  category_name: string | null;
}

/** The view row as PostgREST returns it (every column nullable). */
export type ComplaintFeedRow = { [K in keyof StudentComplaint]?: StudentComplaint[K] | null };

/** View row → StudentComplaint; null when the identity columns are missing. */
export function toStudentComplaint(row: ComplaintFeedRow): StudentComplaint | null {
  if (!row.id || !row.tenant_id || !row.property_id || !row.student_id || !row.created_at) return null;
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    property_id: row.property_id,
    block_id: row.block_id ?? null,
    room_id: row.room_id ?? null,
    bed_id: row.bed_id ?? null,
    student_id: row.student_id,
    category_id: row.category_id ?? null,
    complaint_number: row.complaint_number ?? "",
    title: row.title ?? "",
    description: row.description ?? "",
    priority: row.priority ?? "MEDIUM",
    status: row.status ?? "OPEN",
    assigned_at: row.assigned_at ?? null,
    sla_due_at: row.sla_due_at ?? null,
    sla_breached_at: row.sla_breached_at ?? null,
    resolved_at: row.resolved_at ?? null,
    resolved_by: row.resolved_by ?? null,
    closed_at: row.closed_at ?? null,
    resolution_summary: row.resolution_summary ?? null,
    rating: row.rating ?? null,
    rating_comment: row.rating_comment ?? null,
    reopen_until: row.reopen_until ?? null,
    is_anonymous: row.is_anonymous === true,
    created_at: row.created_at,
    updated_at: row.updated_at ?? row.created_at,
    room_number: row.room_number ?? null,
    block_name: row.block_name ?? null,
    category_name: row.category_name ?? null,
  };
}

export interface ComplaintCategory {
  id: string;
  name: string;
  description: string | null;
  default_priority: string;
  sla_minutes: number;
  display_order: number;
}

export interface ComplaintComment {
  id: string;
  author_user_id: string | null;
  author_role: string | null;
  author_full_name: string | null;
  is_anonymous_author: boolean;
  body: string;
  created_at: string;
}

export interface ComplaintAttachment {
  id: string;
  original_filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

// ─── Status ─────────────────────────────────────────────────────────────────

export type ComplaintStatusGroup = "open" | "in_progress" | "resolved" | "cancelled";
export type ComplaintFilter = "all" | ComplaintStatusGroup;

export interface ComplaintStatusVisual {
  tone: StatusTone;
  icon: LucideIcon;
  group: ComplaintStatusGroup;
  /** i18n key of the pill label ("In progress", never the raw enum). */
  labelKey: string;
  /** i18n key of the detail hero title. */
  heroKey: string;
}

const KNOWN_STATUSES = [
  "OPEN",
  "ASSIGNED",
  "REOPENED",
  "IN_PROGRESS",
  "WAITING_FOR_STUDENT",
  "RESOLVED",
  "CLOSED",
  "CANCELLED",
] as const;
type KnownStatus = (typeof KNOWN_STATUSES)[number];

function isKnownStatus(status: string): status is KnownStatus {
  return (KNOWN_STATUSES as readonly string[]).includes(status);
}

const STATUS_VISUALS: Record<KnownStatus, Omit<ComplaintStatusVisual, "labelKey" | "heroKey">> = {
  OPEN: { tone: "info", icon: CircleDot, group: "open" },
  ASSIGNED: { tone: "info", icon: UserCheck, group: "open" },
  REOPENED: { tone: "warning", icon: RotateCcw, group: "open" },
  IN_PROGRESS: { tone: "warning", icon: Clock, group: "in_progress" },
  WAITING_FOR_STUDENT: { tone: "warning", icon: MessageCircleQuestion, group: "in_progress" },
  RESOLVED: { tone: "success", icon: CircleCheck, group: "resolved" },
  CLOSED: { tone: "success", icon: CircleCheckBig, group: "resolved" },
  CANCELLED: { tone: "neutral", icon: Ban, group: "cancelled" },
};

/**
 * Who reads the complaint. Tone, icon and group never change; a PARENT gets
 * third-person wording (web parent/complaints/complaint-labels.ts: "Waiting
 * for your child" instead of the student's "Waiting for you").
 */
export type ComplaintAudience = "student" | "parent";

const AUDIENCE_NS: Record<ComplaintAudience, string> = {
  student: "complaints",
  parent: "parentComplaints",
};

/** Web COMPLAINT_STATUS_META (colour + icon + group); unknown → neutral "open". */
export function complaintStatusVisual(status: string, audience: ComplaintAudience = "student"): ComplaintStatusVisual {
  const ns = AUDIENCE_NS[audience];
  if (isKnownStatus(status)) {
    return {
      ...STATUS_VISUALS[status],
      labelKey: `${ns}.status.${status}`,
      heroKey: `${ns}.hero.${status}`,
    };
  }
  return {
    tone: "neutral",
    icon: CircleHelp,
    group: "open",
    labelKey: `${ns}.status.UNKNOWN`,
    heroKey: `${ns}.hero.UNKNOWN`,
  };
}

export function matchesComplaintFilter(status: string, filter: ComplaintFilter): boolean {
  return filter === "all" || complaintStatusVisual(status).group === filter;
}

/** Counts per filter bucket (plus "all"), web countComplaintsByFilter. */
export function countComplaintsByFilter(
  rows: ReadonlyArray<Pick<StudentComplaint, "status">>,
): Record<ComplaintFilter, number> {
  const counts: Record<ComplaintFilter, number> = {
    all: rows.length,
    open: 0,
    in_progress: 0,
    resolved: 0,
    cancelled: 0,
  };
  for (const c of rows) counts[complaintStatusVisual(c.status).group] += 1;
  return counts;
}

/** Still being worked on (open or in-progress buckets). */
export function isActiveComplaint(c: Pick<StudentComplaint, "status">): boolean {
  const group = complaintStatusVisual(c.status).group;
  return group === "open" || group === "in_progress";
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const v = new Date(iso).getTime();
  return Number.isNaN(v) ? null : v;
}

/** Web isReopenable: own RESOLVED complaint, now <= reopen_until (the DB checks again). */
export function isReopenable(c: Pick<StudentComplaint, "status" | "reopen_until">, now: number = Date.now()): boolean {
  if (c.status !== "RESOLVED") return false;
  const until = ms(c.reopen_until);
  return until !== null && now <= until;
}

/** Web canRate: RESOLVED / CLOSED and not rated yet (one rating per complaint). */
export function canRateComplaint(c: Pick<StudentComplaint, "status" | "rating">): boolean {
  return (c.status === "RESOLVED" || c.status === "CLOSED") && c.rating == null;
}

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
}

/** Remaining reopen window (web reopenTimeLeft), or null when closed. */
export function reopenTimeLeft(
  c: Pick<StudentComplaint, "status" | "reopen_until">,
  now: number = Date.now(),
): TimeLeft | null {
  if (!isReopenable(c, now)) return null;
  const until = ms(c.reopen_until);
  if (until === null) return null;
  const mins = Math.max(1, Math.floor((until - now) / 60_000));
  if (mins < 60) return { days: 0, hours: 0, minutes: mins };
  const hours = Math.floor(mins / 60);
  if (hours < 24) return { days: 0, hours, minutes: 0 };
  return { days: Math.floor(hours / 24), hours: hours % 24, minutes: 0 };
}

/** "1 day 4 hours" style text for a TimeLeft (web wording). */
export function formatTimeLeft(left: TimeLeft, t: TFunction): string {
  if (left.days === 0 && left.hours === 0) return t("complaints.time.minutes", { count: left.minutes });
  if (left.days === 0) return t("complaints.time.hours", { count: left.hours });
  const days = t("complaints.time.days", { count: left.days });
  return left.hours > 0 ? `${days} ${t("complaints.time.hours", { count: left.hours })}` : days;
}

/** Wording options for a parent reading their child's complaint. */
export interface ComplaintWording {
  audience?: ComplaintAudience;
  /** The child's first name (parent wording: "Aarav can reopen it…"). */
  childName?: string;
}

/**
 * One-line explanation under the detail status card (web
 * complaintStatusDescription; parent: web parent `statusBody`, plus the
 * child's reopen window, since only the child can reopen).
 */
export function complaintStatusDescription(
  c: Pick<StudentComplaint, "status" | "reopen_until">,
  t: TFunction,
  now: number = Date.now(),
  wording: ComplaintWording = {},
): string {
  const ns = AUDIENCE_NS[wording.audience ?? "student"];
  const name = wording.childName ?? "";
  if (c.status === "RESOLVED") {
    const left = reopenTimeLeft(c, now);
    return left
      ? t(`${ns}.description.RESOLVED_open`, { time: formatTimeLeft(left, t), name })
      : t(`${ns}.description.RESOLVED`, { name });
  }
  return isKnownStatus(c.status) ? t(`${ns}.description.${c.status}`, { name }) : t(`${ns}.description.UNKNOWN`, { name });
}

/** SLA state for an active complaint: overdue when breached or past due. */
export function isComplaintOverdue(c: Pick<StudentComplaint, "status" | "sla_due_at" | "sla_breached_at">, now = Date.now()): boolean {
  if (!isActiveComplaint(c)) return false;
  if (c.sla_breached_at) return true;
  const due = ms(c.sla_due_at);
  return due !== null && due < now;
}

// ─── Priority ───────────────────────────────────────────────────────────────

export interface ComplaintPriorityVisual {
  tone: StatusTone;
  icon: LucideIcon;
  labelKey: string;
  hintKey: string;
}

const PRIORITY_VISUALS: Record<ComplaintPriority, Omit<ComplaintPriorityVisual, "labelKey" | "hintKey">> = {
  LOW: { tone: "neutral", icon: SignalLow },
  MEDIUM: { tone: "info", icon: SignalMedium },
  HIGH: { tone: "warning", icon: SignalHigh },
  URGENT: { tone: "danger", icon: Signal },
};

export function isComplaintPriority(value: string): value is ComplaintPriority {
  return value === "LOW" || value === "MEDIUM" || value === "HIGH" || value === "URGENT";
}

/** Web COMPLAINT_PRIORITY_META: priority is always icon + text. */
export function complaintPriorityVisual(priority: string): ComplaintPriorityVisual {
  if (isComplaintPriority(priority)) {
    return {
      ...PRIORITY_VISUALS[priority],
      labelKey: `complaints.priority.${priority}`,
      hintKey: `complaints.priority.hint.${priority}`,
    };
  }
  return { tone: "neutral", icon: SignalMedium, labelKey: "complaints.priority.UNKNOWN", hintKey: "" };
}

// ─── Category ───────────────────────────────────────────────────────────────

export interface CategoryVisual {
  icon: LucideIcon;
  tone: StatusTone;
}

/** Web CATEGORY_RULES (first match wins). Web violet / primary → brand; muted → neutral. */
const CATEGORY_RULES: ReadonlyArray<{ pattern: RegExp; visual: CategoryVisual }> = [
  { pattern: /wi-?fi|internet|network/i, visual: { icon: Wifi, tone: "info" } },
  { pattern: /electr|power|light/i, visual: { icon: Zap, tone: "warning" } },
  { pattern: /plumb|water|tap|geyser|wash ?room|bath|toilet/i, visual: { icon: Droplet, tone: "info" } },
  { pattern: /laundry|wash/i, visual: { icon: WashingMachine, tone: "info" } },
  { pattern: /clean|house|hygiene|pest/i, visual: { icon: Brush, tone: "brand" } },
  { pattern: /furnit|room|bed/i, visual: { icon: BedDouble, tone: "brand" } },
  { pattern: /mess|food|meal/i, visual: { icon: Utensils, tone: "warning" } },
  { pattern: /secur|safety|lock/i, visual: { icon: ShieldCheck, tone: "danger" } },
  { pattern: /\bac\b|air ?con|cool|heat|temperat/i, visual: { icon: Thermometer, tone: "info" } },
  { pattern: /other|misc|general/i, visual: { icon: Ellipsis, tone: "neutral" } },
];

const FALLBACK_CATEGORY: CategoryVisual = { icon: LayoutGrid, tone: "brand" };

export function categoryVisual(name: string | null | undefined): CategoryVisual {
  const n = name?.trim();
  if (!n) return FALLBACK_CATEGORY;
  return CATEGORY_RULES.find((r) => r.pattern.test(n))?.visual ?? FALLBACK_CATEGORY;
}

/** Web formatSla: 45 → "45 minutes", 240 → "4 hours", 2160 → "1.5 days"; ≤ 0 → null. */
export function formatSla(minutes: number | null | undefined, t: TFunction): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const round = (n: number) => Math.round(n * 10) / 10;
  if (minutes < 60) return t("complaints.sla.minutes", { count: Math.round(minutes) });
  if (minutes < 24 * 60) return t("complaints.sla.hours", { count: round(minutes / 60) });
  return t("complaints.sla.days", { count: round(minutes / (24 * 60)) });
}

/** The property's catch-all category (web OTHER_RE). */
const OTHER_RE = /\bothers?\b/i;

export function findOtherCategory<T extends Pick<ComplaintCategory, "name">>(categories: readonly T[]): T | null {
  return categories.find((c) => OTHER_RE.test(c.name)) ?? null;
}

/**
 * Entry points that pre-fill the form (plan D2: the old mobile room-change
 * sheet became a complaint; the Mess tab's "Raise a complaint").
 */
export type ComplaintTopic = "room-change" | "mess";

export function isComplaintTopic(value: unknown): value is ComplaintTopic {
  return value === "room-change" || value === "mess";
}

const TOPIC_RULES: Record<ComplaintTopic, RegExp> = {
  "room-change": /room\s*(change|shift|transfer|swap)|bed\s*(change|shift|swap)|relocat/i,
  mess: /mess|food|meal/i,
};

/**
 * The category a topic pre-selects: a matching category of the hostel
 * ("Room change", "Mess/Food"), else the catch-all "Other" (web: "Not sure?
 * Choose Other"), else none (the student picks).
 */
export function categoryForTopic<T extends Pick<ComplaintCategory, "name">>(
  categories: readonly T[],
  topic: ComplaintTopic,
): T | null {
  return categories.find((c) => TOPIC_RULES[topic].test(c.name)) ?? findOtherCategory(categories);
}

// ─── Location ───────────────────────────────────────────────────────────────

/** "Block A · Room 101 · Bed B1" from the parts the student may see (web locationLabel). */
export function complaintLocation(
  c: Pick<StudentComplaint, "block_name" | "room_number">,
  bedCode: string | null,
  t: TFunction,
): string | null {
  const block = c.block_name?.trim();
  const room = c.room_number?.trim();
  const parts = [
    block ? (/^block\b/i.test(block) ? block : t("complaints.location.block", { name: block })) : null,
    room ? (/^room\b/i.test(room) ? room : t("complaints.location.room", { name: room })) : null,
    bedCode ? (/^bed\b/i.test(bedCode) ? bedCode : t("complaints.location.bed", { name: bedCode })) : null,
  ].filter((p): p is string => !!p);
  return parts.length ? parts.join(" · ") : null;
}

// ─── List search / filters / sort (web my-complaints-filters.ts) ────────────

export type ComplaintSort = "newest" | "oldest" | "priority";
export const ANY = "any";
export const UNCATEGORISED = "none";

export interface ComplaintListFilters {
  priority: ComplaintPriority | typeof ANY;
  /** A category id, UNCATEGORISED or ANY. */
  category: string;
  sort: ComplaintSort;
}

export const DEFAULT_LIST_FILTERS: ComplaintListFilters = { priority: ANY, category: ANY, sort: "newest" };

export function activeFilterCount(f: ComplaintListFilters): number {
  return (f.priority !== ANY ? 1 : 0) + (f.category !== ANY ? 1 : 0) + (f.sort !== "newest" ? 1 : 0);
}

/** Category choices from the student's own complaints, by name; "Uncategorised" last. */
export function categoryOptions(
  rows: ReadonlyArray<Pick<StudentComplaint, "category_id" | "category_name">>,
): Array<{ key: string; name: string | null }> {
  const byKey = new Map<string, string | null>();
  let hasUncategorised = false;
  for (const r of rows) {
    if (r.category_id) byKey.set(r.category_id, r.category_name);
    else hasUncategorised = true;
  }
  const options = [...byKey.entries()]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "en-IN"));
  if (hasUncategorised) options.push({ key: UNCATEGORISED, name: null });
  return options;
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Title, category or number; "2611 0005" finds "C-2611-0005" (web matchesComplaintSearch). */
export function matchesComplaintSearch(
  row: Pick<StudentComplaint, "title" | "category_name" | "complaint_number">,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const fields = [row.title, row.category_name ?? "", row.complaint_number];
  if (fields.some((f) => f.toLowerCase().includes(query))) return true;
  const q = compact(query);
  return q.length > 0 && compact(row.complaint_number).includes(q);
}

export function matchesListFilters(
  row: Pick<StudentComplaint, "priority" | "category_id">,
  f: ComplaintListFilters,
): boolean {
  if (f.priority !== ANY && row.priority !== f.priority) return false;
  if (f.category === ANY) return true;
  if (f.category === UNCATEGORISED) return !row.category_id;
  return row.category_id === f.category;
}

const PRIORITY_RANK: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, URGENT: 3 };

/** New array; ties fall back to newest first. */
export function sortComplaints<T extends Pick<StudentComplaint, "priority" | "created_at">>(
  rows: readonly T[],
  sort: ComplaintSort,
): T[] {
  const created = (r: T) => ms(r.created_at) ?? 0;
  return [...rows].sort((a, b) => {
    if (sort === "oldest") return created(a) - created(b);
    if (sort === "priority") {
      const diff = (PRIORITY_RANK[b.priority] ?? -1) - (PRIORITY_RANK[a.priority] ?? -1);
      if (diff !== 0) return diff;
    }
    return created(b) - created(a);
  });
}

// ─── Timeline (web buildComplaintTimeline) ──────────────────────────────────

/**
 * Status timeline from stored timestamps only (created_at, assigned_at,
 * resolved_at, reopened_at, closed_at), ordered by time. Statuses without a
 * timestamp of their own (In progress, Waiting for your reply, Cancelled)
 * are the current step with "Updated <updated_at>"; steps that have not
 * happened yet are upcoming. `formatLong` renders an instant on the
 * hostel's clock.
 */
export function complaintTimeline(
  c: Pick<
    StudentComplaint,
    "status" | "created_at" | "updated_at" | "assigned_at" | "resolved_at" | "closed_at" | "resolution_summary"
  >,
  reopenedAt: string | null,
  resolvedByLabel: string | null,
  t: TFunction,
  formatLong: (iso: string) => string,
  wording: ComplaintWording = {},
): TimelineStep[] {
  type EventStep = TimelineStep & { at: number };
  // Only the steps phrased to the reader change for a parent.
  const isParent = wording.audience === "parent";
  const name = wording.childName ?? "";
  const waitingTitle = isParent ? t("parentComplaints.timeline.waiting", { name }) : t("complaints.timeline.waiting");
  const waitingNote = isParent ? t("parentComplaints.timeline.waitingNote", { name }) : t("complaints.timeline.waitingNote");
  const reopenedNote = isParent ? t("parentComplaints.timeline.reopenedNote") : t("complaints.timeline.reopenedNote");
  const events: EventStep[] = [];
  const join = (...parts: Array<string | null | undefined>) => parts.filter((p): p is string => !!p).join("\n");
  const summary = c.resolution_summary?.trim() || null;
  const resolvedNote = resolvedByLabel
    ? t("complaints.timeline.resolvedBy", { name: resolvedByLabel })
    : t("complaints.timeline.resolvedByTeam");
  const resolvedDetail = (time: string | null) =>
    join(resolvedNote, time, summary ? t("complaints.timeline.summary", { summary }) : null);

  const push = (key: string, title: string, detail: (time: string) => string, iso: string | null) => {
    const at = ms(iso);
    if (at === null || !iso) return;
    events.push({ key, title, detail: detail(formatLong(iso)), state: "done", at });
  };
  push("raised", t("complaints.timeline.raised"), (time) => time, c.created_at);
  push("assigned", t("complaints.timeline.assigned"), (time) => join(t("complaints.timeline.assignedNote"), time), c.assigned_at);
  push("resolved", t("complaints.timeline.resolved"), (time) => resolvedDetail(time), c.resolved_at);
  push("reopened", t("complaints.timeline.reopened"), (time) => join(reopenedNote, time), reopenedAt);
  push("closed", t("complaints.timeline.closed"), (time) => time, c.closed_at);
  events.sort((a, b) => a.at - b.at);

  const steps: TimelineStep[] = events.map(({ at: _at, ...step }) => step);
  const updated = ms(c.updated_at) !== null ? t("complaints.timeline.updated", { time: formatLong(c.updated_at) }) : null;
  const upcoming = (key: string, title: string): TimelineStep => ({ key, title, state: "upcoming" });
  // The status's own event is current when it is the latest thing that
  // happened; otherwise (no stamp on a legacy row, or an older event before a
  // reopen) the step is added at the end, timed with updated_at at most.
  const markCurrent = (key: string, fallback: TimelineStep) => {
    const last = steps[steps.length - 1];
    if (last && last.key === key) steps[steps.length - 1] = { ...last, state: "current" };
    else steps.push({ ...fallback, key: `${fallback.key}-current`, state: "current" });
  };

  switch (c.status) {
    case "OPEN":
      markCurrent("raised", { key: "raised", title: t("complaints.timeline.raised"), state: "current" });
      steps.push(upcoming("assigned-next", t("complaints.timeline.assignedNext")));
      steps.push(upcoming("resolution", t("complaints.timeline.resolution")));
      break;
    case "ASSIGNED":
      markCurrent("assigned", {
        key: "assigned",
        title: t("complaints.timeline.assigned"),
        detail: join(t("complaints.timeline.assignedNote"), updated),
        state: "current",
      });
      steps.push(upcoming("progress-next", t("complaints.timeline.progressNext")));
      steps.push(upcoming("resolution", t("complaints.timeline.resolution")));
      break;
    case "IN_PROGRESS":
      steps.push({
        key: "progress",
        title: t("complaints.timeline.inProgress"),
        detail: join(t("complaints.timeline.inProgressNote"), updated),
        state: "current",
        tone: "warning",
        icon: Clock,
      });
      steps.push(upcoming("resolution", t("complaints.timeline.resolution")));
      break;
    case "WAITING_FOR_STUDENT":
      steps.push({
        key: "waiting",
        title: waitingTitle,
        detail: join(waitingNote, updated),
        state: "current",
        tone: "warning",
        icon: MessageCircleQuestion,
      });
      steps.push(upcoming("resolution", t("complaints.timeline.resolution")));
      break;
    case "REOPENED":
      markCurrent("reopened", {
        key: "reopened",
        title: t("complaints.timeline.reopened"),
        detail: join(reopenedNote, updated),
        state: "current",
      });
      steps.push(upcoming("resolution", t("complaints.timeline.resolution")));
      break;
    case "RESOLVED":
      markCurrent("resolved", {
        key: "resolved",
        title: t("complaints.timeline.resolved"),
        detail: resolvedDetail(updated),
        state: "current",
      });
      steps.push(upcoming("closed-next", t("complaints.timeline.closed")));
      break;
    case "CLOSED":
      markCurrent("closed", { key: "closed", title: t("complaints.timeline.closed"), detail: updated ?? undefined, state: "current" });
      break;
    case "CANCELLED":
      steps.push({
        key: "cancelled",
        title: t("complaints.timeline.cancelled"),
        detail: join(t("complaints.timeline.cancelledNote"), updated),
        state: "current",
        tone: "neutral",
        icon: Ban,
      });
      break;
    default: {
      const last = steps[steps.length - 1];
      if (last) steps[steps.length - 1] = { ...last, state: "current" };
    }
  }
  return steps;
}

// ─── Conversation ───────────────────────────────────────────────────────────

/** Web ROLE_LABEL (author_role is set by a trigger, so it is trustworthy). */
export function authorRoleKey(role: string | null): string | null {
  switch (role) {
    case "WARDEN":
      return "complaints.chat.roles.WARDEN";
    case "ADMIN":
    case "HOSTEL_ADMIN":
      return "complaints.chat.roles.ADMIN";
    case "SUPER_ADMIN":
      return "complaints.chat.roles.SUPER_ADMIN";
    case "ACCOUNTANT":
      return "complaints.chat.roles.ACCOUNTANT";
    default:
      return null;
  }
}

/** Web: "mine" = written by the signed-in user, or any STUDENT-role message. */
export function isOwnComment(c: Pick<ComplaintComment, "author_user_id" | "author_role">, userId: string | null): boolean {
  return (userId !== null && c.author_user_id === userId) || c.author_role === "STUDENT";
}

// ─── Photos (web create-complaint.ts + the complaint-media bucket) ──────────

export const MAX_COMPLAINT_PHOTOS = 3;
/** Bucket limit (`complaint-media`: 2 MB; JPG / PNG / WebP). */
export const MAX_COMPLAINT_PHOTO_BYTES = 2 * 1024 * 1024;
export const COMPLAINT_MEDIA_BUCKET = "complaint-media";

/** Web safeFileName: keeps [A-Za-z0-9._-], collapses dashes, last 80 chars. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(-80) || "photo";
}

/** `{tenant}/{property}/{complaint}/{epoch_ms}-{index}-{safe_name}` (contract B14 upload path). */
export function complaintPhotoPath(
  c: { tenant_id: string; property_id: string; id: string },
  index: number,
  fileName: string,
  now: number = Date.now(),
): string {
  return `${c.tenant_id}/${c.property_id}/${c.id}/${now}-${index}-${safeFileName(fileName)}`;
}

/** 1_234_567 → "1.2 MB"; null/invalid → null (web formatFileSize). */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

// ─── Errors (web complaintErrorMessage) ─────────────────────────────────────

/**
 * i18n key for a complaint write error: the DB guard / trigger messages,
 * RLS denials and storage limits. Unknown errors → `fallbackKey`.
 */
export function complaintErrorKey(e: unknown, fallbackKey: string): string {
  const message = e && typeof e === "object" && "message" in e ? String(e.message) : "";
  const code = e && typeof e === "object" && "code" in e ? String(e.code) : "";
  const hint = e && typeof e === "object" && "hint" in e ? String(e.hint) : "";
  const m = message.toLowerCase();
  if (hint === "COMPLAINT_IMMUTABLE") return "complaints.errors.immutable";
  if (m.includes("closed complaint can only be reopened")) return "complaints.errors.closed";
  if (m.includes("cancelled complaint")) return "complaints.errors.cancelled";
  if (m.includes("reopen window has expired") || m.includes("staff-controlled") || m.includes("only the student can reopen")) {
    return "complaints.errors.reopenWindow";
  }
  if (m.includes("invalid complaint status change")) return "complaints.errors.statusChanged";
  if (code === "42501" || m.includes("row-level security") || m.includes("permission denied")) {
    return "complaints.errors.forbidden";
  }
  if (m.includes("exceeded the maximum allowed size") || m.includes("payload too large") || m.includes("too large")) {
    return "complaints.errors.photoTooLarge";
  }
  if (m.includes("mime type") && m.includes("not supported")) return "complaints.errors.photoType";
  if (m.includes("network request failed") || m.includes("failed to fetch")) return "complaints.errors.network";
  return fallbackKey;
}
