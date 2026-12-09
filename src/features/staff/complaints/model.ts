/**
 * Staff Complaints: pure rules (no React, no Supabase), ported from web
 * - src/lib/complaints-access.ts (ComplaintsPermissions, wardenComplaintsPermissions,
 *   canChangeComplaintStatus, complaintLocation),
 * - src/lib/property-complaints.ts (STATUS_FILTERS / groups, sort presets,
 *   `?status=` deep link, search sanitising, count filters, complaintSla),
 * - src/components/hostel/complaints/complaint-display.ts (useStatusTargets),
 * - src/schemas/complaint.ts COMPLAINT_STATUS_TRANSITIONS (mirrors the DB
 *   trigger fn_complaint_validate_status_transition),
 * - src/components/complaints/ComplaintTimeline.tsx (staff timeline).
 *
 * UI gating only: RLS (`complaints warden update` = can_manage_complaints,
 * block-scoped) and the status / summary triggers are the authority.
 *
 * A raised complaint's content is read-only for every role (CMP1, owner
 * decision 2026-12-09; `trg_complaints_immutable_content`): the only staff
 * actions are status moves and Assign / Reassign warden. There is no edit
 * permission.
 */
import type { TFunction } from "i18next";
import {
  Ban,
  CircleCheck,
  CircleCheckBig,
  CircleDot,
  Clock,
  Flag,
  Hourglass,
  Lock,
  RotateCcw,
  TriangleAlert,
  UserCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";

import type { TimelineStep } from "@/design/Timeline";
import { propertyDayStartIso, propertyToday, shiftDateKey } from "@/lib/property-time";
import { isUuid } from "@/lib/uuid";
import { COMPLAINT_PRIORITIES, type ComplaintPriority } from "@/schemas/complaint";
import type { StatusTone } from "@/theme/status";

import { formatDurationShort } from "../brief/model";
import type { StaffRole } from "../staff-scope";

// ─── Row ────────────────────────────────────────────────────────────────────

/** `v_complaints_feed` columns (security_invoker: the view masks an anonymous student). */
export const STAFF_COMPLAINT_COLUMNS =
  "id, tenant_id, property_id, block_id, room_id, bed_id, student_id, category_id, complaint_number, title, description, priority, status, assigned_to, assigned_at, sla_due_at, sla_breached_at, resolved_at, resolved_by, closed_at, resolution_summary, rating, rating_comment, reopen_until, is_anonymous, created_at, updated_at, student_full_name, student_admission_number, room_number, block_name, category_name";

export interface StaffComplaint {
  id: string;
  tenant_id: string;
  property_id: string;
  block_id: string | null;
  room_id: string | null;
  bed_id: string | null;
  student_id: string | null;
  category_id: string | null;
  complaint_number: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  assigned_to: string | null;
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
  student_full_name: string | null;
  student_admission_number: string | null;
  room_number: string | null;
  block_name: string | null;
  category_name: string | null;
}

/** A list row plus its bed code (the view only carries bed_id; web withBedCodes). */
export type StaffComplaintRow = StaffComplaint & { bed_code: string | null };

/** A raw view row: every column nullable. */
export type StaffComplaintFeedRow = { [K in keyof StaffComplaint]?: StaffComplaint[K] | null };

/** View row → complaint; rows missing their identity / tenancy columns are dropped. */
export function toStaffComplaint(r: StaffComplaintFeedRow): StaffComplaint | null {
  if (!r.id || !r.tenant_id || !r.property_id || !r.status || !r.created_at) return null;
  return {
    id: r.id,
    tenant_id: r.tenant_id,
    property_id: r.property_id,
    block_id: r.block_id ?? null,
    room_id: r.room_id ?? null,
    bed_id: r.bed_id ?? null,
    student_id: r.student_id ?? null,
    category_id: r.category_id ?? null,
    complaint_number: r.complaint_number ?? "",
    title: r.title ?? "",
    description: r.description ?? "",
    priority: r.priority ?? "MEDIUM",
    status: r.status,
    assigned_to: r.assigned_to ?? null,
    assigned_at: r.assigned_at ?? null,
    sla_due_at: r.sla_due_at ?? null,
    sla_breached_at: r.sla_breached_at ?? null,
    resolved_at: r.resolved_at ?? null,
    resolved_by: r.resolved_by ?? null,
    closed_at: r.closed_at ?? null,
    resolution_summary: r.resolution_summary ?? null,
    rating: r.rating ?? null,
    rating_comment: r.rating_comment ?? null,
    reopen_until: r.reopen_until ?? null,
    is_anonymous: r.is_anonymous === true,
    created_at: r.created_at,
    updated_at: r.updated_at ?? r.created_at,
    student_full_name: r.student_full_name ?? null,
    student_admission_number: r.student_admission_number ?? null,
    room_number: r.room_number ?? null,
    block_name: r.block_name ?? null,
    category_name: r.category_name ?? null,
  };
}

// ─── Status ─────────────────────────────────────────────────────────────────

/** Web OPEN_COMPLAINT_STATUSES: everything not resolved / closed / cancelled. */
export const OPEN_COMPLAINT_STATUSES = ["OPEN", "ASSIGNED", "IN_PROGRESS", "WAITING_FOR_STUDENT", "REOPENED"] as const;
/** Web QUEUE_PRIORITIES (the "Open urgent & high" view). */
export const QUEUE_PRIORITIES = ["URGENT", "HIGH"] as const;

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

function isKnownStatus(s: string): s is KnownStatus {
  return (KNOWN_STATUSES as readonly string[]).includes(s);
}

export interface StaffStatusVisual {
  tone: StatusTone;
  icon: LucideIcon;
  /** i18n key (staff wording: "Waiting for student", not the student's "Waiting for you"). */
  labelKey: string;
}

/** Web STATUS_META: colour + icon + label, never colour alone. */
const STATUS_VISUALS: Record<KnownStatus, Omit<StaffStatusVisual, "labelKey">> = {
  OPEN: { tone: "info", icon: CircleDot },
  REOPENED: { tone: "warning", icon: RotateCcw },
  WAITING_FOR_STUDENT: { tone: "warning", icon: Hourglass },
  ASSIGNED: { tone: "info", icon: UserCheck },
  IN_PROGRESS: { tone: "warning", icon: Wrench },
  RESOLVED: { tone: "success", icon: CircleCheck },
  CLOSED: { tone: "neutral", icon: Lock },
  CANCELLED: { tone: "neutral", icon: Ban },
};

export function staffStatusVisual(status: string): StaffStatusVisual {
  if (isKnownStatus(status)) return { ...STATUS_VISUALS[status], labelKey: `staffComplaints.status.${status}` };
  return { tone: "neutral", icon: CircleDot, labelKey: "staffComplaints.status.UNKNOWN" };
}

export function isOpenComplaint(status: string): boolean {
  return (OPEN_COMPLAINT_STATUSES as readonly string[]).includes(status);
}

// ─── Filters (web ComplaintFilters / STATUS_FILTERS / SORT_PRESETS) ─────────

export const STATUS_FILTERS = ["ALL", "OPEN", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED", "CANCELLED"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export type StatusGroup = Exclude<StatusFilter, "ALL">;

/** Statuses behind each chip: "Open" = not picked up yet (new, reopened, legacy waiting). */
export const STATUS_GROUPS: Readonly<Record<StatusGroup, readonly string[]>> = {
  OPEN: ["OPEN", "REOPENED", "WAITING_FOR_STUDENT"],
  ASSIGNED: ["ASSIGNED"],
  IN_PROGRESS: ["IN_PROGRESS"],
  RESOLVED: ["RESOLVED"],
  CLOSED: ["CLOSED"],
  CANCELLED: ["CANCELLED"],
};

export const STATUS_FILTER_ICONS: Readonly<Record<StatusFilter, LucideIcon>> = {
  ALL: Flag,
  OPEN: CircleDot,
  ASSIGNED: UserCheck,
  IN_PROGRESS: Wrench,
  RESOLVED: CircleCheck,
  CLOSED: Lock,
  CANCELLED: Ban,
};

/** Web SCOPE_OPTIONS ("Show"): everything, not resolved yet, open urgent & high. */
export type ScopeChoice = "ALL" | "UNRESOLVED" | "URGENT";
export const SCOPE_CHOICES: readonly ScopeChoice[] = ["ALL", "UNRESOLVED", "URGENT"];

export type ComplaintSortPreset = "raised-desc" | "raised-asc" | "priority-desc" | "sla-asc";
export const SORT_PRESETS: readonly ComplaintSortPreset[] = ["raised-desc", "raised-asc", "priority-desc", "sla-asc"];
export const DEFAULT_SORT: ComplaintSortPreset = "raised-desc";

/** Urgent first (web PRIORITY_OPTIONS = the enum reversed). */
export const PRIORITY_OPTIONS: readonly ComplaintPriority[] = [...COMPLAINT_PRIORITIES].reverse();
/** "Urgent first" bucket order for the priority sort (priority is text in the DB). */
export const PRIORITY_ORDER: readonly ComplaintPriority[] = ["URGENT", "HIGH", "MEDIUM", "LOW"];

export const ALL = "ALL";
export const NO_BLOCK = "none";

export interface ComplaintFilters {
  status: StatusFilter;
  scope: ScopeChoice;
  /** Category id or ALL. */
  categoryId: string;
  /** Block id, NO_BLOCK or ALL. */
  blockId: string;
  priority: ComplaintPriority | typeof ALL;
  /** Warden only: unassigned + assigned to me (web "Mine & unassigned"). */
  mineOnly: boolean;
  /** Hostel Admin triage view (mobile): open + unassigned, or open + SLA overdue. */
  triage: TriageView;
  sort: ComplaintSortPreset;
}

/**
 * Admin triage views (V3 "complaint triage"). Both are open complaints only
 * (web OPEN_COMPLAINT_STATUSES):
 * - UNASSIGNED: nobody is assigned yet (web Assign quick action "unassigned only");
 * - OVERDUE: the SLA is breached or already past due, the same rule as the
 *   SLA breached KPI (fn_complaint_tab_counts `sla_breached_count`).
 * "Open urgent & high" is the existing `scope: "URGENT"`.
 */
export type TriageView = "NONE" | "UNASSIGNED" | "OVERDUE";
export const TRIAGE_VIEWS: readonly Exclude<TriageView, "NONE">[] = ["UNASSIGNED", "OVERDUE"];

export const DEFAULT_FILTERS: ComplaintFilters = {
  status: "ALL",
  triage: "NONE",
  scope: "ALL",
  categoryId: ALL,
  blockId: ALL,
  priority: ALL,
  mineOnly: false,
  sort: DEFAULT_SORT,
};

/** Web complaintStatusFromSearch: a `?status=` deep link (Brief / dashboard "pending" → not resolved yet). */
export function filtersFromStatusParam(
  status: string | undefined,
): Pick<ComplaintFilters, "status" | "scope" | "triage"> {
  if (status === "OPEN" || status === "PENDING") return { status: "ALL", scope: "UNRESOLVED", triage: "NONE" };
  if (status === "REOPENED" || status === "WAITING_FOR_STUDENT") return { status: "OPEN", scope: "ALL", triage: "NONE" };
  if (status === "UNASSIGNED" || status === "OVERDUE") return { status: "ALL", scope: "ALL", triage: status };
  const chip = STATUS_FILTERS.find((s) => s === status);
  return { status: chip ?? "ALL", scope: "ALL", triage: "NONE" };
}

/** Filters in the filter sheet that differ from the defaults (status chips sit outside it). */
export function activeFilterCount(f: ComplaintFilters): number {
  return [
    f.sort !== DEFAULT_SORT,
    f.scope !== "ALL",
    f.triage !== "NONE",
    f.categoryId !== ALL,
    f.blockId !== ALL,
    f.priority !== ALL,
    f.mineOnly,
  ].filter(Boolean).length;
}

/** PostgREST's or() treats , ( ) as separators: keep them (and wildcards) out of the term. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\]/g, " ").trim();
}

export { isUuid };

/** The filters that change a count (fn_complaint_tab_counts), normalised so equal filters share a cache entry. */
export interface CountFilters {
  categoryId: string | null;
  blockId: string | null;
  priority: string | null;
  q: string;
  urgentOnly: boolean;
  unresolvedOnly: boolean;
  mineFor: string | null;
}

export const NO_COUNT_FILTERS: CountFilters = {
  categoryId: null,
  blockId: null,
  priority: null,
  q: "",
  urgentOnly: false,
  unresolvedOnly: false,
  mineFor: null,
};

export function countFilters(f: ComplaintFilters, q: string, userId: string | null): CountFilters {
  return {
    categoryId: f.categoryId === ALL ? null : f.categoryId,
    blockId: f.blockId === ALL ? null : f.blockId,
    priority: f.priority === ALL ? null : f.priority,
    q: sanitizeSearch(q),
    urgentOnly: f.scope === "URGENT",
    unresolvedOnly: f.scope === "UNRESOLVED",
    mineFor: f.mineOnly && isUuid(userId) ? userId : null,
  };
}

export interface TabCounts {
  all: number;
  unresolved: number;
  inProgress: number;
  resolvedThisWeek: number;
  slaBreached: number;
  groups: Record<StatusGroup, number>;
}

export function statusFilterCount(counts: TabCounts, s: StatusFilter): number {
  return s === "ALL" ? counts.all : counts.groups[s];
}

/** Monday 00:00 of the current week on the property clock ("Resolved this week"). */
export function weekStartIso(tz: string, now: Date = new Date()): string {
  const today = propertyToday(tz, now);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return propertyDayStartIso(shiftDateKey(today, -((dow + 6) % 7)), tz);
}

// ─── Permissions (web complaints-access.ts) ─────────────────────────────────

export interface ComplaintsPermissions {
  /** Start working / Resolve (warden: `complaints`, block-scoped; admin: always). */
  canChangeStatus: boolean;
  /** Assign / reassign a warden (Hostel Admin only; B22 / web saveAdminComplaint). */
  canAssign: boolean;
  /** Admin triage views (unassigned / SLA overdue) and the triage card. */
  canTriage: boolean;
  /** Reopen override (Hostel Admin holding complaint_reopen_override; the RPC checks again). */
  canReopenOverride: boolean;
  /** Link the student to their profile (students RLS: students_view for a Warden). */
  canViewStudents: boolean;
  /** A Warden's own block (status moves only there); null = the whole property. */
  manageBlockId: string | null;
  /** Hide the room / block of an anonymous complaint (the Warden's strict identity view). */
  hideAnonymousLocation: boolean;
  /** "Mine & unassigned" filter (web: warden area only; complaints are assigned to wardens). */
  canFilterMine: boolean;
  /** CSV export of the filtered list (web canExport: admin always, warden with `complaints`). */
  canExport: boolean;
}

/**
 * Web ADMIN_COMPLAINTS_PERMISSIONS for HOSTEL_ADMIN; web
 * wardenComplaintsPermissions for WARDEN (one coarse `complaints` key behind
 * can_view_complaints and the block-scoped can_manage_complaints).
 */
export function staffComplaintsPermissions(
  role: StaffRole,
  can: (key: string) => boolean,
  blockId: string | null,
): ComplaintsPermissions {
  if (role === "HOSTEL_ADMIN") {
    return {
      canChangeStatus: true,
      canAssign: true,
      canReopenOverride: true,
      canTriage: true,
      canViewStudents: true,
      manageBlockId: null,
      hideAnonymousLocation: false,
      canFilterMine: false,
      canExport: true,
    };
  }
  const canManage = can("complaints");
  return {
    canChangeStatus: canManage,
    canAssign: false,
    canReopenOverride: false,
    canTriage: false,
    canViewStudents: can("students_view"),
    manageBlockId: blockId,
    hideAnonymousLocation: true,
    canFilterMine: true,
    canExport: canManage,
  };
}

/** Web canChangeComplaintStatus: status moves only inside the staff member's block. */
export function canChangeComplaintStatus(p: ComplaintsPermissions, c: Pick<StaffComplaint, "block_id">): boolean {
  if (!p.canChangeStatus) return false;
  return !p.manageBlockId || p.manageBlockId === c.block_id;
}

/** True when the only thing stopping a status move is the warden's block scope. */
export function isOutsideManagedBlock(p: ComplaintsPermissions, c: Pick<StaffComplaint, "block_id">): boolean {
  return p.canChangeStatus && !!p.manageBlockId && p.manageBlockId !== c.block_id;
}

/** Web complaintLocation: room / block, or nulls when this area hides an anonymous complaint's place. */
export function complaintPlace(
  p: ComplaintsPermissions,
  c: Pick<StaffComplaint, "is_anonymous" | "room_number" | "block_name">,
): { room: string | null; block: string | null } {
  if (c.is_anonymous && p.hideAnonymousLocation) return { room: null, block: null };
  return { room: c.room_number, block: c.block_name };
}

/** Web complaintStudentLink: never for an anonymous complaint. */
export function canOpenComplaintStudent(
  p: ComplaintsPermissions,
  c: Pick<StaffComplaint, "is_anonymous" | "student_id">,
): boolean {
  return !c.is_anonymous && !!c.student_id && p.canViewStudents;
}

// ─── Transitions (web COMPLAINT_STATUS_TRANSITIONS = DB trigger) ───────────

export const COMPLAINT_STATUS_TRANSITIONS: Readonly<Record<string, readonly string[]>> = {
  OPEN: ["ASSIGNED", "IN_PROGRESS", "RESOLVED"],
  ASSIGNED: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED"],
  REOPENED: ["ASSIGNED", "IN_PROGRESS", "RESOLVED"],
  WAITING_FOR_STUDENT: ["IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["REOPENED", "CLOSED"],
  CANCELLED: [],
  CLOSED: [],
};

/** A status move offered as an action (Assign warden is its own action: canAssignComplaint). */
export type StatusTarget = "IN_PROGRESS" | "RESOLVED" | "REOPENED";
/** Targets a staff status write may set directly (web setStaffComplaintStatus). */
export type StaffStatusMove = "IN_PROGRESS" | "RESOLVED";

export function isAllowedTransition(from: string, to: string): boolean {
  return (COMPLAINT_STATUS_TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Web useStatusTargets: the workflow moves (CLOSED is the system's job) the
 * caller may make: Start working / Resolve need canChangeStatus within the
 * block; Reopen (override) only for an admin the database says holds the
 * override, on a RESOLVED / CLOSED complaint. Assigning a warden is not a
 * status move here (web): it has its own Assign / Reassign warden action
 * (canAssignComplaint), which also covers an Assigned / In progress one.
 */
export function statusTargets(
  c: Pick<StaffComplaint, "status" | "block_id">,
  p: ComplaintsPermissions,
  canOverrideReopen: boolean,
): StatusTarget[] {
  const canMove = canChangeComplaintStatus(p, c);
  const next = (COMPLAINT_STATUS_TRANSITIONS[c.status] ?? []).filter(
    (s): s is StatusTarget => (s === "IN_PROGRESS" || s === "RESOLVED") && canMove,
  );
  const canReopen =
    p.canReopenOverride && (c.status === "RESOLVED" || c.status === "CLOSED") && canOverrideReopen;
  return canReopen ? [...next, "REOPENED"] : next;
}

// ─── SLA (web complaintSla) ─────────────────────────────────────────────────

export interface SlaVisual {
  tone: StatusTone;
  icon: LucideIcon;
  label: string;
  isBreached: boolean;
}

/** "SLA in 1h 20m" / "Breached 35m ago" / "Resolved", colour + icon. */
export function complaintSlaVisual(
  c: Pick<StaffComplaint, "status" | "sla_due_at" | "sla_breached_at">,
  t: TFunction,
  now: number = Date.now(),
): SlaVisual {
  if (c.status === "RESOLVED") return { tone: "success", icon: CircleCheck, label: t("staffComplaints.sla.resolved"), isBreached: false };
  if (c.status === "CLOSED") return { tone: "neutral", icon: CircleCheckBig, label: t("staffComplaints.sla.closed"), isBreached: false };
  if (c.status === "CANCELLED") return { tone: "neutral", icon: Ban, label: t("staffComplaints.sla.cancelled"), isBreached: false };
  const due = c.sla_due_at ? new Date(c.sla_due_at).getTime() : Number.NaN;
  if (Number.isNaN(due)) {
    return c.sla_breached_at
      ? { tone: "danger", icon: TriangleAlert, label: t("staffComplaints.sla.breachedNoTime"), isBreached: true }
      : { tone: "neutral", icon: Clock, label: t("staffComplaints.sla.none"), isBreached: false };
  }
  const dueMin = (due - now) / 60_000;
  if (c.sla_breached_at || dueMin < 0) {
    return {
      tone: "danger",
      icon: TriangleAlert,
      label: t("staffComplaints.sla.breached", { time: formatDurationShort(-dueMin, t) }),
      isBreached: true,
    };
  }
  return {
    tone: dueMin < 60 ? "warning" : "success",
    icon: Clock,
    label: t("staffComplaints.sla.dueIn", { time: formatDurationShort(dueMin, t) }),
    isBreached: false,
  };
}

// ─── Timeline (web ComplaintTimeline + the reopen stamp) ────────────────────

/**
 * Created, Assigned, Reopened, Resolved, Closed, SLA breached (stored
 * timestamps only, oldest first), with the SLA due time upcoming while the
 * complaint is open. `formatLong` renders an instant on the property clock.
 */
export function staffComplaintTimeline(
  c: Pick<
    StaffComplaint,
    "status" | "created_at" | "assigned_at" | "resolved_at" | "closed_at" | "sla_due_at" | "sla_breached_at"
  >,
  reopenedAt: string | null,
  t: TFunction,
  formatLong: (iso: string) => string,
  now: number = Date.now(),
): TimelineStep[] {
  type Stamped = TimelineStep & { at: number };
  const out: Stamped[] = [];
  const push = (key: string, titleKey: string, iso: string | null, extra?: Partial<TimelineStep>) => {
    if (!iso) return;
    const at = new Date(iso).getTime();
    if (Number.isNaN(at)) return;
    out.push({ key, title: t(titleKey), detail: formatLong(iso), state: "done", at, ...extra });
  };
  push("created", "staffComplaints.timeline.created", c.created_at);
  push("assigned", "staffComplaints.timeline.assigned", c.assigned_at, { icon: UserCheck });
  push("reopened", "staffComplaints.timeline.reopened", reopenedAt, { icon: RotateCcw, tone: "warning" });
  push("breached", "staffComplaints.timeline.breached", c.sla_breached_at, { icon: TriangleAlert, tone: "danger", state: "failed" });
  push("resolved", "staffComplaints.timeline.resolved", c.resolved_at, { icon: CircleCheck, tone: "success" });
  push("closed", "staffComplaints.timeline.closed", c.closed_at, { icon: Lock });
  const due = c.sla_due_at ? new Date(c.sla_due_at).getTime() : Number.NaN;
  if (c.sla_due_at && !Number.isNaN(due)) {
    const isOpen = isOpenComplaint(c.status);
    push("due", "staffComplaints.timeline.slaDue", c.sla_due_at, {
      icon: Clock,
      state: isOpen && due > now ? "upcoming" : "done",
    });
  }
  out.sort((a, b) => a.at - b.at);
  const steps: TimelineStep[] = out.map(({ at: _at, ...s }) => s);
  // The newest event that already happened is the current step.
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const s = steps[i];
    if (s && s.state === "done") {
      steps[i] = { ...s, state: "current" };
      break;
    }
  }
  return steps;
}

// ─── Errors ─────────────────────────────────────────────────────────────────

/** Contract B22 hints → i18n keys. */
const B22_HINT_KEYS: Readonly<Record<string, string>> = {
  COMPLAINT_FORBIDDEN: "staffComplaints.errors.forbidden",
  COMPLAINT_NOT_FOUND: "staffComplaints.errors.notFound",
  COMPLAINT_TRANSITION_INVALID: "staffComplaints.errors.statusChanged",
  COMPLAINT_CLOSE_AUTOMATIC: "staffComplaints.errors.closeAutomatic",
  COMPLAINT_USE_REOPEN_OVERRIDE: "staffComplaints.errors.useOverride",
  COMPLAINT_SUMMARY_REQUIRED: "staffComplaints.errors.summaryRequired",
  COMPLAINT_SUMMARY_INVALID: "staffComplaints.errors.summaryTooLong",
  COMPLAINT_STATUS_INVALID: "staffComplaints.errors.statusChanged",
  COMPLAINT_PATCH_INVALID: "staffComplaints.errors.generic",
  COMPLAINT_ASSIGNEE_INVALID: "staffComplaints.errors.assigneeInvalid",
  COMPLAINT_ASSIGNEE_REQUIRED: "staffComplaints.errors.assigneeRequired",
  /** CMP1: a content change (title, description, category, priority, place, ...) on a raised complaint. */
  COMPLAINT_IMMUTABLE: "staffComplaints.errors.immutable",
};

/**
 * i18n key for a failed staff complaint write: contract hints, the DB
 * trigger messages (transition, resolution summary), the reopen override
 * RPC, RLS denials and the network. Unknown → `fallbackKey`.
 */
export function staffComplaintErrorKey(e: unknown, fallbackKey: string): string {
  const get = (k: string) => (e && typeof e === "object" && k in e ? String((e as Record<string, unknown>)[k] ?? "") : "");
  const key = get("key");
  if (key.startsWith("staffComplaints.")) return key;
  const hint = get("hint");
  const mapped = hint ? B22_HINT_KEYS[hint] : undefined;
  if (mapped) return mapped;
  const code = get("code");
  const m = get("message").toLowerCase();
  if (get("name") === "NotDeployedError") return "staffComplaints.errors.notDeployed";
  if (m.includes("network request failed") || m.includes("failed to fetch")) return "staffComplaints.errors.offline";
  if (m.includes("warden can't take complaints") || m.includes("warden can’t take complaints")) {
    return "staffComplaints.errors.assigneeInvalid";
  }
  if (m.includes("assigned complaint needs a warden")) return "staffComplaints.errors.assigneeRequired";
  if (m.includes("resolution summary")) return "staffComplaints.errors.summaryRequired";
  if (m.includes("invalid complaint status change") || m.includes("can only be reopened") || m.includes("only a resolved or closed")) {
    return "staffComplaints.errors.statusChanged";
  }
  if (m.includes("cancelled complaint")) return "staffComplaints.errors.cancelled";
  if (m.includes("at least 10 characters") || m.includes("1000 characters or fewer")) return "staffComplaints.errors.reasonRequired";
  if (m.includes("reopen override")) return "staffComplaints.errors.noOverride";
  if (code === "P0002" || m.includes("not found")) return "staffComplaints.errors.notFound";
  if (code === "42501" || m.includes("row-level security") || m.includes("permission denied")) {
    return "staffComplaints.errors.forbidden";
  }
  return fallbackKey;
}

// ─── Assign (web usePropertyWardens / wardensForBlock, B22 assignee rule) ───

/**
 * A warden the admin may assign: an active WARDEN role on this property
 * (role_assignments, readable by a Hostel Admin), with the complaints module
 * not switched off. The name comes from the property's staff roster
 * (property_staff.user_id) when the warden has a roster row; profiles are
 * self-only under RLS, so there is no other name source on the device.
 */
export interface AssignableWarden {
  userId: string;
  /** Roster name, or null when the warden has no linked roster row. */
  name: string | null;
  designation: string | null;
  employeeId: string | null;
  /** Block-scoped grant; null = every block of the property. */
  blockId: string | null;
  blockName: string | null;
  /** `permissions.complaints !== false` (B22 / web assertWarden). */
  takesComplaints: boolean;
  /** Earliest active grant, for a stable order and the fallback label. */
  grantedAt: string;
}

/**
 * Web wardensForBlock: a property-wide warden covers every complaint; a
 * block warden only complaints of that block. One entry per person, only
 * wardens who take complaints (the B22 assignee check, so the list never
 * offers someone the server refuses).
 */
export function wardensForBlock(list: readonly AssignableWarden[], blockId: string | null): AssignableWarden[] {
  const seen = new Set<string>();
  return list.filter((w) => {
    if (!w.takesComplaints) return false;
    if (w.blockId && w.blockId !== blockId) return false;
    if (seen.has(w.userId)) return false;
    seen.add(w.userId);
    return true;
  });
}

/**
 * Display name: "You", the roster name, the employee id, else "Warden 2"
 * (numbered in `list` order, which is stable: earliest grant first).
 */
export function wardenDisplayName(
  w: Pick<AssignableWarden, "userId" | "name" | "employeeId">,
  list: readonly Pick<AssignableWarden, "userId">[],
  selfId: string | null,
  t: TFunction,
): string {
  if (selfId && w.userId === selfId) return t("staffComplaints.wardens.you");
  if (w.name?.trim()) return w.name.trim();
  if (w.employeeId?.trim()) return t("staffComplaints.wardens.employee", { id: w.employeeId.trim() });
  const ids = [...new Set(list.map((x) => x.userId))];
  const n = ids.indexOf(w.userId);
  return n >= 0 ? t("staffComplaints.wardens.numbered", { n: n + 1 }) : t("staffComplaints.wardens.unnamed");
}

/**
 * Assign / Reassign warden (web canAssignComplaintWarden): Hostel Admin, on a
 * complaint whose work is not done yet (open, reopened, assigned, in
 * progress, waiting for the student). B22 re-checks it.
 */
export function canAssignComplaint(p: ComplaintsPermissions, c: Pick<StaffComplaint, "status">): boolean {
  return p.canAssign && isOpenComplaint(c.status);
}
