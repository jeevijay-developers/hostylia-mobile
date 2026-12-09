/**
 * Staff Gate: the pure rules of web `src/lib/gate-access.ts`,
 * `src/components/warden/gate/gate-format.ts`, `ApprovalDetailsDialog`,
 * `VisitorDetailsDialog` and the scan outcomes of `CameraQrScanner`, plus the
 * B2 / B3 contract codes (docs/V2-BACKEND-CONTRACT.md).
 *
 * Access (web resolveGateAccess, UI only — RLS re-checks every read / write):
 * | Area                   | Needs                                                   |
 * |------------------------|---------------------------------------------------------|
 * | Approvals, pending KPI | gate_passes_view                                        |
 * | Approve / Reject       | gate_passes_view + gate_passes_edit                     |
 * | Scan, currently out    | gate_passes_view + gate_passes_edit + gate_events       |
 * | Visitors               | visitors_view                                           |
 * | Register visitor       | visitors_view + visitors_create                         |
 * | Visitor check IN / OUT | visitors_view + visitors_edit + gate_events             |
 * | Live feed              | gate_events + (gate_passes_view or visitors_view); each |
 * |                        | event type only with its own view permission            |
 * | Overdue returns alert  | gate_passes_view + gate_events                          |
 * Admin permissions are all true.
 */
import type { TFunction } from "i18next";
import {
  Ban,
  CircleCheck,
  CircleCheckBig,
  CircleHelp,
  CircleX,
  Clock,
  FilePen,
  Hourglass,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
  TimerOff,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from "lucide-react-native";

import type { TimelineStep } from "@/design/Timeline";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

import type { GateTabParam } from "../staff-scope";

// ─── Access ─────────────────────────────────────────────────────────────────

export type GateTab = GateTabParam;

export const GATE_TABS: readonly GateTab[] = ["approvals", "scan", "visitors", "feed"];

export interface GateAccess {
  /** Gate pass data (Approvals, Pending KPI). */
  passes: boolean;
  /** Approve / Reject a pass. */
  decidePasses: boolean;
  /** QR / manual check IN-OUT of a pass, and the students currently out. */
  scan: boolean;
  /** Visitor data (Visitors tab and KPIs). */
  visitors: boolean;
  registerVisitor: boolean;
  /** Visitor check IN / OUT. */
  checkVisitors: boolean;
  /** Gate events may be read at all. */
  events: boolean;
  /** Student (gate pass) events may appear in the feed and the entry / exit counts. */
  feedPassEvents: boolean;
  /** Visitor events may appear in the feed and the entry / exit counts. */
  feedVisitorEvents: boolean;
  /** Live feed tab. */
  feed: boolean;
  /** The overdue-returns alert (web OverdueOutPassAlerts: passes && events). */
  overdue: boolean;
  /** At least one Gate area is open. */
  any: boolean;
  /** Tabs to render, in display order. */
  tabs: GateTab[];
}

export function resolveGateAccess(can: (key: string) => boolean): GateAccess {
  const passes = can("gate_passes_view");
  const visitors = can("visitors_view");
  const events = can("gate_events");
  const feedPassEvents = events && passes;
  const feedVisitorEvents = events && visitors;
  const feed = feedPassEvents || feedVisitorEvents;
  const scan = passes && can("gate_passes_edit") && events;
  const tabs: GateTab[] = [];
  if (passes) tabs.push("approvals");
  if (scan) tabs.push("scan");
  if (visitors) tabs.push("visitors");
  if (feed) tabs.push("feed");
  return {
    passes,
    decidePasses: passes && can("gate_passes_edit"),
    scan,
    visitors,
    registerVisitor: visitors && can("visitors_create"),
    checkVisitors: visitors && can("visitors_edit") && events,
    events,
    feedPassEvents,
    feedVisitorEvents,
    feed,
    overdue: passes && events,
    any: passes || visitors,
    tabs,
  };
}

/** A tab that is not authorised can never stay selected (web pickGateTab). */
export function pickGateTab(access: GateAccess, requested: string | null | undefined): GateTab | null {
  const found = access.tabs.find((t) => t === requested);
  return found ?? access.tabs[0] ?? null;
}

export function parseGateTab(value: string | string[] | undefined): GateTab | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return GATE_TABS.find((t) => t === raw) ?? null;
}

// ─── Statuses ───────────────────────────────────────────────────────────────

/** Statuses a warden / admin may decide (web decideGatePass, B2 step 6). */
export const DECIDABLE_PASS_STATUSES = ["PENDING_WARDEN", "PENDING_PARENT", "DRAFT"] as const;

export function isDecidablePass(status: string): boolean {
  return (DECIDABLE_PASS_STATUSES as readonly string[]).includes(status);
}

export type ApprovalFilter = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export const APPROVAL_FILTERS: readonly ApprovalFilter[] = ["PENDING", "APPROVED", "REJECTED", "EXPIRED"];

/** Statuses each Approvals filter loads (web APPROVAL_FILTER_STATUSES, server-side `status in`). */
export const APPROVAL_FILTER_STATUSES: Readonly<Record<ApprovalFilter, readonly string[]>> = {
  PENDING: ["PENDING_WARDEN", "PENDING_PARENT"],
  APPROVED: ["APPROVED", "ACTIVE", "COMPLETED"],
  REJECTED: ["REJECTED"],
  EXPIRED: ["EXPIRED"],
};

export const APPROVAL_FILTER_ICONS: Readonly<Record<ApprovalFilter, LucideIcon>> = {
  PENDING: Hourglass,
  APPROVED: CircleCheck,
  REJECTED: CircleX,
  EXPIRED: TimerOff,
};

export type VisitorView = "all" | "expected" | "inside" | "checked_out";

export const VISITOR_VIEWS: readonly VisitorView[] = ["all", "expected", "inside", "checked_out"];

export const VISITOR_VIEW_ICONS: Readonly<Record<VisitorView, LucideIcon>> = {
  all: UserRound,
  expected: Clock,
  inside: LogIn,
  checked_out: LogOut,
};

export type FeedFilter = "all" | "entry" | "exit" | "alerts";

export const FEED_FILTERS: readonly FeedFilter[] = ["all", "entry", "exit", "alerts"];

export const FEED_FILTER_ICONS: Readonly<Record<FeedFilter, LucideIcon>> = {
  all: Clock,
  entry: LogIn,
  exit: LogOut,
  alerts: TriangleAlert,
};

export interface GateVisual {
  tone: StatusTone;
  icon: LucideIcon;
  /** i18n key. */
  labelKey: string;
}

/** Staff wording of a gate-pass status (web PASS_STATUS in gate-format.ts). */
const PASS_VISUAL: Readonly<Record<string, GateVisual>> = {
  DRAFT: { tone: "neutral", icon: FilePen, labelKey: "staffGate.passStatus.DRAFT" },
  PENDING_WARDEN: { tone: "warning", icon: Hourglass, labelKey: "staffGate.passStatus.PENDING_WARDEN" },
  PENDING_PARENT: { tone: "info", icon: UserRound, labelKey: "staffGate.passStatus.PENDING_PARENT" },
  APPROVED: { tone: "success", icon: CircleCheck, labelKey: "staffGate.passStatus.APPROVED" },
  ACTIVE: { tone: "warning", icon: LogOut, labelKey: "staffGate.passStatus.ACTIVE" },
  COMPLETED: { tone: "success", icon: CircleCheckBig, labelKey: "staffGate.passStatus.COMPLETED" },
  REJECTED: { tone: "danger", icon: CircleX, labelKey: "staffGate.passStatus.REJECTED" },
  EXPIRED: { tone: "neutral", icon: TimerOff, labelKey: "staffGate.passStatus.EXPIRED" },
  CANCELLED: { tone: "neutral", icon: Ban, labelKey: "staffGate.passStatus.CANCELLED" },
};

const UNKNOWN_VISUAL: GateVisual = { tone: "neutral", icon: CircleHelp, labelKey: "staffGate.passStatus.unknown" };

function ms(iso: string | null | undefined): number {
  return iso ? new Date(iso).getTime() : Number.NaN;
}

/** Out on the pass (ACTIVE) and past the expected return time. */
export function isOverdue(pass: { status: string; expected_in_at: string }, now: number): boolean {
  return pass.status === "ACTIVE" && ms(pass.expected_in_at) < now;
}

/** Status pill of a pass; an ACTIVE pass past its return time reads "Overdue". */
export function passVisual(pass: { status: string; expected_in_at: string }, now: number): GateVisual {
  if (isOverdue(pass, now)) {
    return { tone: "danger", icon: TriangleAlert, labelKey: "staffGate.passStatus.overdue" };
  }
  return PASS_VISUAL[pass.status] ?? UNKNOWN_VISUAL;
}

/** Visitor statuses (DB visitors_status_check; web VISITOR_STATUS). */
const VISITOR_VISUAL: Readonly<Record<string, GateVisual>> = {
  REQUESTED: { tone: "info", icon: Clock, labelKey: "staffGate.visitorStatus.REQUESTED" },
  APPROVED: { tone: "success", icon: CircleCheck, labelKey: "staffGate.visitorStatus.APPROVED" },
  CHECKED_IN: { tone: "success", icon: LogIn, labelKey: "staffGate.visitorStatus.CHECKED_IN" },
  CHECKED_OUT: { tone: "neutral", icon: LogOut, labelKey: "staffGate.visitorStatus.CHECKED_OUT" },
  REJECTED: { tone: "danger", icon: CircleX, labelKey: "staffGate.visitorStatus.REJECTED" },
  EXPIRED: { tone: "neutral", icon: TimerOff, labelKey: "staffGate.visitorStatus.EXPIRED" },
  CANCELLED: { tone: "neutral", icon: Ban, labelKey: "staffGate.visitorStatus.CANCELLED" },
};

export function visitorVisual(status: string): GateVisual {
  return VISITOR_VISUAL[status] ?? { ...UNKNOWN_VISUAL, labelKey: "staffGate.visitorStatus.unknown" };
}

/** Web VisitorDetailsDialog: check IN while the visitor is neither inside nor checked out. */
export function canCheckInVisitor(status: string): boolean {
  return status !== "CHECKED_IN" && status !== "CHECKED_OUT";
}

/** Web VisitorDetailsDialog: check OUT only while inside. */
export function canCheckOutVisitor(status: string): boolean {
  return status === "CHECKED_IN";
}

/** Visitors that never count as "today's" visitors (web validVisitorsToday). */
export const INVALID_VISITOR_STATUSES = ["REJECTED", "CANCELLED"] as const;

// ─── Approval chain (web ApprovalDetailsDialog) ─────────────────────────────

export type ApprovalStep = "APPROVED" | "REJECTED" | "PENDING";

export interface ChainPass {
  status: string;
  requires_parent_approval: boolean;
  parent_approved_at: string | null;
  warden_approved_at: string | null;
}

export function approvalChain(pass: ChainPass): { parent: ApprovalStep | null; warden: ApprovalStep } {
  const parent: ApprovalStep | null = pass.requires_parent_approval
    ? pass.parent_approved_at
      ? "APPROVED"
      : pass.status === "REJECTED" && !pass.warden_approved_at
        ? "REJECTED"
        : "PENDING"
    : null;
  const warden: ApprovalStep = pass.warden_approved_at
    ? "APPROVED"
    : pass.status === "REJECTED"
      ? "REJECTED"
      : "PENDING";
  return { parent, warden };
}

export const APPROVAL_STEP_VISUAL: Readonly<Record<ApprovalStep, { tone: StatusTone; icon: LucideIcon }>> = {
  APPROVED: { tone: "success", icon: CircleCheck },
  REJECTED: { tone: "danger", icon: CircleX },
  PENDING: { tone: "neutral", icon: Clock },
};

// ─── Staff timeline ─────────────────────────────────────────────────────────

export interface TimelinePass extends ChainPass {
  created_at: string;
  updated_at: string;
  out_at: string;
  expected_in_at: string;
  qr_expires_at: string | null;
  actual_out_at: string | null;
  actual_in_at: string | null;
}

/**
 * The pass's life from the staff side, built only from stored timestamps
 * (web buildGatePassTimeline): requested, decision, left, returned. The
 * return step is overdue (ACTIVE past expected_in_at) or late (returned after
 * expected_in_at); the leave step shows when the OUT window is over
 * (B3 step 7: coalesce(qr_expires_at, expected_in_at) has passed).
 */
export function staffPassTimeline(
  pass: TimelinePass,
  rejectedAt: string | null,
  t: TFunction,
  fmt: Formatters,
  now: number,
): TimelineStep[] {
  const steps: TimelineStep[] = [
    {
      key: "requested",
      title: t("staffGate.steps.requested"),
      detail: fmt.dateTime(pass.created_at),
      state: "done",
      tone: "brand",
      icon: Send,
    },
  ];
  const { status } = pass;
  if (pass.warden_approved_at) {
    steps.push({
      key: "decision",
      title: t("staffGate.steps.approved"),
      detail: fmt.dateTime(pass.warden_approved_at),
      state: "done",
      tone: "success",
      icon: ShieldCheck,
    });
  } else if (status === "REJECTED") {
    steps.push({
      key: "decision",
      title: t("staffGate.steps.rejected"),
      detail: fmt.dateTime(rejectedAt ?? pass.updated_at),
      state: "failed",
    });
  } else if (isDecidablePass(status)) {
    steps.push({
      key: "decision",
      title: t("staffGate.steps.decision"),
      detail: t("staffGate.steps.waitingDecision"),
      state: "current",
      tone: "warning",
      icon: Hourglass,
    });
  } else if (status === "CANCELLED") {
    steps.push({
      key: "decision",
      title: t("staffGate.steps.cancelled"),
      detail: fmt.dateTime(pass.updated_at),
      state: "failed",
    });
  }

  if (pass.actual_out_at) {
    steps.push({
      key: "out",
      title: t("staffGate.steps.left"),
      detail: fmt.dateTime(pass.actual_out_at),
      state: "done",
      tone: "info",
      icon: LogOut,
    });
  } else if (status === "APPROVED") {
    const windowOver = ms(pass.qr_expires_at ?? pass.expected_in_at) < now;
    steps.push({
      key: "out",
      title: t("staffGate.steps.leave"),
      detail: windowOver ? t("staffGate.steps.leaveWindowOver") : t("staffGate.steps.leaveFrom", { time: fmt.dateTime(pass.out_at) }),
      state: "current",
      tone: windowOver ? "danger" : "brand",
      icon: windowOver ? TimerOff : LogOut,
    });
  } else if (status === "EXPIRED") {
    steps.push({
      key: "out",
      title: t("staffGate.steps.expired"),
      detail: t("staffGate.steps.neverUsed"),
      state: "failed",
    });
  }

  const dueBy = t("staffGate.steps.dueBy", { time: fmt.dateTime(pass.expected_in_at) });
  if (pass.actual_in_at) {
    const late = ms(pass.actual_in_at) > ms(pass.expected_in_at);
    steps.push({
      key: "in",
      title: late ? t("staffGate.steps.returnedLate") : t("staffGate.steps.returned"),
      detail: `${fmt.dateTime(pass.actual_in_at)} · ${dueBy}`,
      state: "done",
      tone: late ? "warning" : "success",
      icon: late ? TriangleAlert : LogIn,
    });
  } else if (status === "ACTIVE") {
    const overdue = ms(pass.expected_in_at) < now;
    steps.push({
      key: "in",
      title: overdue ? t("staffGate.steps.overdue") : t("staffGate.steps.returnExpected"),
      detail: dueBy,
      state: "current",
      tone: overdue ? "danger" : "info",
      icon: overdue ? TriangleAlert : LogIn,
    });
  } else if (status === "APPROVED" || isDecidablePass(status)) {
    steps.push({ key: "in", title: t("staffGate.steps.return"), detail: dueBy, state: "upcoming" });
  }
  return steps;
}

// ─── Overdue ────────────────────────────────────────────────────────────────

/** Whole minutes past `expectedInAt` (0 when not yet due). */
export function overdueMinutes(expectedInAt: string, now: number): number {
  const diff = now - ms(expectedInAt);
  return Number.isFinite(diff) && diff > 0 ? Math.floor(diff / 60_000) : 0;
}

/** "2h 05m" / "45m" (web formatOverdue), translated. */
export function formatOverdue(minutes: number, t: TFunction): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0
    ? t("staffGate.duration.hoursMinutes", { hours: h, minutes: String(m).padStart(2, "0") })
    : t("staffGate.duration.minutes", { minutes: m });
}

// ─── QR payload ─────────────────────────────────────────────────────────────

/**
 * The student's QR is the JSON string `{"id":"<pass uuid>","t":"<token>"}`
 * (web CameraQrScanner, contract B3). Anything else is not a Hostylia pass.
 */
export function parseGateQr(raw: string): { passId: string; token: string } | null {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;
  const id = "id" in payload ? payload.id : undefined;
  const token = "t" in payload ? payload.t : undefined;
  if (typeof id !== "string" || typeof token !== "string" || !id || !token) return null;
  return { passId: id, token };
}

// ─── Scan outcomes ──────────────────────────────────────────────────────────

/**
 * What a scan attempt ended with. `code` is the contract machine code (B3
 * `gate-scan` envelope or the same rule applied by the direct fallback).
 */
export type ScanFailureCode =
  | "GATE_PASS_TOKEN_INVALID"
  | "GATE_PASS_NOT_FOUND"
  | "GATE_PASS_NO_QR"
  | "GATE_PASS_QR_EXPIRED"
  | "GATE_PASS_ALREADY_OUT"
  | "GATE_PASS_NOT_APPROVED"
  | "GATE_PASS_NOT_ACTIVE"
  | "GATE_FORBIDDEN"
  | "WRONG_PROPERTY"
  | "NOT_A_PASS"
  | "IDEMPOTENCY_KEY_REUSED"
  | "RATE_LIMITED"
  | "STATUS_CHANGED"
  /** GPM1 manual entry: wrong / unknown pass number or code (one generic answer). */
  | "GATE_PASS_CODE_INVALID"
  /** GPM1 manual entry: too many wrong codes (10 per 15 minutes per staff member). */
  | "GATE_MANUAL_RATE_LIMITED"
  /** GPM1 manual entry: the gate-scan function or the database does not support codes yet. */
  | "MANUAL_CODE_UNAVAILABLE"
  | "NETWORK"
  | "UNKNOWN";

export const KNOWN_SCAN_CODES: readonly ScanFailureCode[] = [
  "GATE_PASS_TOKEN_INVALID",
  "GATE_PASS_NOT_FOUND",
  "GATE_PASS_NO_QR",
  "GATE_PASS_QR_EXPIRED",
  "GATE_PASS_ALREADY_OUT",
  "GATE_PASS_NOT_APPROVED",
  "GATE_PASS_NOT_ACTIVE",
  "GATE_FORBIDDEN",
  "WRONG_PROPERTY",
  "NOT_A_PASS",
  "IDEMPOTENCY_KEY_REUSED",
  "RATE_LIMITED",
  "STATUS_CHANGED",
  "GATE_PASS_CODE_INVALID",
  "GATE_MANUAL_RATE_LIMITED",
  "MANUAL_CODE_UNAVAILABLE",
  "NETWORK",
  "UNKNOWN",
];

/** Outcome groups shown on the result card (web CameraQrScanner states + B3 codes). */
export type ScanOutcomeKind = "invalid" | "expired" | "alreadyUsed" | "denied" | "retry";

export function scanOutcomeKind(code: ScanFailureCode): ScanOutcomeKind {
  switch (code) {
    case "GATE_PASS_TOKEN_INVALID":
    case "GATE_PASS_NOT_FOUND":
    case "GATE_PASS_NO_QR":
    case "NOT_A_PASS":
    case "GATE_PASS_CODE_INVALID":
      return "invalid";
    case "GATE_PASS_QR_EXPIRED":
      return "expired";
    case "GATE_PASS_ALREADY_OUT":
    case "GATE_PASS_NOT_APPROVED":
    case "GATE_PASS_NOT_ACTIVE":
    case "STATUS_CHANGED":
      return "alreadyUsed";
    case "GATE_FORBIDDEN":
    case "WRONG_PROPERTY":
    case "GATE_MANUAL_RATE_LIMITED":
      return "denied";
    case "IDEMPOTENCY_KEY_REUSED":
    case "MANUAL_CODE_UNAVAILABLE":
    case "RATE_LIMITED":
    case "NETWORK":
    case "UNKNOWN":
      return "retry";
  }
}

export const SCAN_OUTCOME_VISUAL: Readonly<Record<ScanOutcomeKind, { tone: StatusTone; icon: LucideIcon }>> = {
  invalid: { tone: "danger", icon: CircleX },
  expired: { tone: "warning", icon: TimerOff },
  alreadyUsed: { tone: "warning", icon: TriangleAlert },
  denied: { tone: "danger", icon: Ban },
  retry: { tone: "neutral", icon: CircleHelp },
};

/** May the same intent be sent again (same idempotency key)? Transport-level failures only. */
export function isRetryableScan(code: ScanFailureCode): boolean {
  return code === "NETWORK" || code === "UNKNOWN" || code === "RATE_LIMITED";
}

// ─── Decision errors (B2 hints / direct fallback) ───────────────────────────

const DECISION_ERROR_KEYS: Readonly<Record<string, string>> = {
  GATE_FORBIDDEN: "staffGate.errors.forbidden",
  GATE_PASS_NOT_FOUND: "staffGate.errors.notFound",
  GATE_PASS_NOT_PENDING: "staffGate.errors.notPending",
  GATE_REASON_REQUIRED: "staffGate.errors.reasonRequired",
  GATE_REASON_TOO_LONG: "staffGate.errors.reasonTooLong",
  GATE_DECISION_INVALID: "staffGate.errors.generic",
  NOT_AUTHENTICATED: "staffGate.errors.session",
};

export function decisionErrorKey(code: string | null | undefined): string {
  return (code && DECISION_ERROR_KEYS[code]) || "staffGate.errors.decideFailed";
}
