/**
 * Student gate pass: the rules and wording of web
 * `src/components/student/gate-pass/gate-pass-status.ts` and
 * `GatePassTimeline.tsx`, ported for the native screens.
 *
 * Statuses (DB check constraint): DRAFT, PENDING_WARDEN, PENDING_PARENT
 * (legacy, rewritten to PENDING_WARDEN by `fn_gate_passes_no_parent_approval`),
 * APPROVED, ACTIVE (scanned out), COMPLETED (scanned back in), REJECTED,
 * EXPIRED (`fn_scan_overdue_gate_passes`: approved but never used before the
 * return time), CANCELLED.
 * Columns: the return time is `expected_in_at` (never `expected_return_at`);
 * scans set `actual_out_at` / `actual_in_at`.
 */
import type { TFunction } from "i18next";
import {
  Ban,
  CircleCheck,
  CircleSlash,
  Clock,
  DoorOpen,
  FilePen,
  Hourglass,
  LogIn,
  LogOut,
  Send,
  ShieldCheck,
  TimerOff,
  TriangleAlert,
  CircleX,
  UserCheck,
  type LucideIcon,
} from "lucide-react-native";

import type { TimelineStep } from "@/design/Timeline";
import type { Formatters } from "@/lib/format";
import type { Json, Tables } from "@/lib/supabase";
import type { StatusTone } from "@/theme/status";

/** Columns the student screens read (list, detail, Home card, timeline). */
export const STUDENT_PASS_COLUMNS =
  "id, pass_number, status, reason, destination, out_at, expected_in_at, created_at, updated_at, qr_expires_at, requires_parent_approval, parent_approved_at, warden_approved_at, actual_out_at, actual_in_at, decision_reason";

type GatePassRow = Tables<"gate_passes">;

export type StudentPass = Pick<
  GatePassRow,
  | "id"
  | "pass_number"
  | "status"
  | "reason"
  | "destination"
  | "out_at"
  | "expected_in_at"
  | "created_at"
> &
  Partial<
    Pick<
      GatePassRow,
      | "updated_at"
      | "qr_expires_at"
      | "requires_parent_approval"
      | "parent_approved_at"
      | "warden_approved_at"
      | "actual_out_at"
      | "actual_in_at"
      | "decision_reason"
    >
  >;

/** How many recent passes the list loads (web MY_PASSES_LIMIT, shared with Home). */
export const MY_PASSES_LIMIT = 20;

export const PENDING_PASS_STATUSES = ["PENDING_WARDEN", "PENDING_PARENT"] as const;

export function isPendingPass(status: string): boolean {
  return status === "PENDING_WARDEN" || status === "PENDING_PARENT";
}

/** Statuses a student may move to CANCELLED (RLS gp_student_cancel + guard trigger; web CANCELLABLE_STATUSES). */
export const CANCELLABLE_STATUSES = ["PENDING_WARDEN", "PENDING_PARENT", "APPROVED"] as const;

export function isCancellablePass(status: string): boolean {
  return (CANCELLABLE_STATUSES as readonly string[]).includes(status);
}

/** A QR is only issued (and scannable) for these (web isScannable / reissueGatePassQrToken). */
export function isScannablePass(status: string): boolean {
  return status === "APPROVED" || status === "ACTIVE";
}

function ms(iso: string | null | undefined): number {
  if (!iso) return Number.NaN;
  return new Date(iso).getTime();
}

/** Scanned out and past the expected return time (late on return). */
export function isOverduePass(pass: StudentPass, now: number = Date.now()): boolean {
  return pass.status === "ACTIVE" && ms(pass.expected_in_at) < now;
}

/**
 * Approved but the QR can no longer be used to LEAVE: the gate refuses OUT
 * once `coalesce(qr_expires_at, expected_in_at)` has passed (web scanGatePass,
 * B3 step 7); the pass then expires (`fn_scan_overdue_gate_passes`).
 */
export function isLeaveWindowOver(pass: StudentPass, now: number = Date.now()): boolean {
  if (pass.status !== "APPROVED") return false;
  const limit = ms(pass.qr_expires_at ?? pass.expected_in_at);
  return Number.isFinite(limit) && limit < now;
}

/**
 * Scanned back in after the expected return time. (The gate also marks an
 * entry late after the hostel curfew; that flag lives on `gate_events`.)
 */
export function isLateReturn(pass: StudentPass): boolean {
  if (!pass.actual_in_at) return false;
  return ms(pass.actual_in_at) > ms(pass.expected_in_at);
}

// ─── Filters (web "My Requests" tabs) ───────────────────────────────────────

export type GatePassFilter = "all" | "pending" | "approved" | "rejected";

/** Tab bucket of a status; null = only listed under "All" (cancelled, expired, unknown). */
export function passBucket(status: string): Exclude<GatePassFilter, "all"> | null {
  switch (status) {
    case "DRAFT":
    case "PENDING_WARDEN":
    case "PENDING_PARENT":
      return "pending";
    case "APPROVED":
    case "ACTIVE":
    case "COMPLETED":
      return "approved";
    case "REJECTED":
      return "rejected";
    default:
      return null;
  }
}

export function matchesFilter(status: string, filter: GatePassFilter): boolean {
  return filter === "all" || passBucket(status) === filter;
}

// ─── Visuals ────────────────────────────────────────────────────────────────

export type PassVisual = {
  tone: StatusTone;
  icon: LucideIcon;
  /** i18n key under `gatePass.status.*`. */
  labelKey: string;
};

export function passVisual(pass: StudentPass, now: number = Date.now()): PassVisual {
  if (isOverduePass(pass, now)) {
    return { tone: "danger", icon: TriangleAlert, labelKey: "gatePass.status.overdue" };
  }
  return passStatusVisual(pass.status);
}

/**
 * Tone + icon for a gate-pass status alone (no overdue check). Use it where
 * only the status column is loaded, e.g. the parent pass history.
 */
export function passStatusVisual(status: string): PassVisual {
  if (isPendingPass(status)) {
    return { tone: "warning", icon: Hourglass, labelKey: "gatePass.status.pending" };
  }
  switch (status) {
    case "DRAFT":
      return { tone: "neutral", icon: FilePen, labelKey: "gatePass.draft" };
    case "APPROVED":
      return { tone: "success", icon: CircleCheck, labelKey: "gatePass.status.approved" };
    case "ACTIVE":
      return { tone: "info", icon: DoorOpen, labelKey: "gatePass.status.active" };
    case "COMPLETED":
      return { tone: "success", icon: LogIn, labelKey: "gatePass.status.completed" };
    case "REJECTED":
      return { tone: "danger", icon: CircleX, labelKey: "gatePass.status.rejected" };
    case "CANCELLED":
      return { tone: "neutral", icon: CircleSlash, labelKey: "gatePass.status.cancelled" };
    case "EXPIRED":
      return { tone: "neutral", icon: TimerOff, labelKey: "gatePass.status.expired" };
    default:
      return { tone: "neutral", icon: Clock, labelKey: "gatePass.status.unknown" };
  }
}

/** Heading of the detail status card (web heroTitle). */
export function passHeroTitleKey(status: string): string {
  switch (status) {
    case "DRAFT":
      return "gatePass.hero.draft";
    case "PENDING_WARDEN":
    case "PENDING_PARENT":
      return "gatePass.hero.pending";
    case "APPROVED":
      return "gatePass.hero.approved";
    case "ACTIVE":
      return "gatePass.hero.active";
    case "COMPLETED":
      return "gatePass.hero.completed";
    case "REJECTED":
      return "gatePass.hero.rejected";
    case "EXPIRED":
      return "gatePass.hero.expired";
    case "CANCELLED":
      return "gatePass.hero.cancelled";
    default:
      return "gatePass.status.unknown";
  }
}

/** One-line explanation under the status heading (web gatePassStatusDescription). */
export function passStatusDescription(pass: StudentPass, canWrite: boolean, t: TFunction): string {
  switch (pass.status) {
    case "DRAFT":
      return t("gatePass.describe.draft");
    case "PENDING_WARDEN":
      return t("gatePass.describe.pendingWarden");
    case "PENDING_PARENT":
      return t("gatePass.describe.pendingParent");
    case "APPROVED":
      return canWrite ? t("gatePass.describe.approvedQr") : t("gatePass.describe.approved");
    case "ACTIVE":
      return t("gatePass.describe.active");
    case "COMPLETED":
      return t("gatePass.describe.completed");
    case "REJECTED": {
      const reason = pass.decision_reason?.trim();
      return reason ? t("gatePass.describe.rejectedReason", { reason }) : t("gatePass.describe.rejected");
    }
    case "EXPIRED":
      return t("gatePass.describe.expired");
    case "CANCELLED":
      return t("gatePass.describe.cancelled");
    default:
      return t("gatePass.describe.unknown");
  }
}

/**
 * The pass to feature: out now (ACTIVE) first, then approved and ready to
 * scan, then the newest pending request. Past passes are never headlined.
 */
export function pickHeadlinePass<T extends StudentPass>(passes: readonly T[]): T | null {
  return (
    passes.find((p) => p.status === "ACTIVE") ??
    passes.find((p) => p.status === "APPROVED") ??
    passes.find((p) => isPendingPass(p.status)) ??
    null
  );
}

/** Open passes other than `except` (pending, approved or out): shown as a hint in the request form. */
export function openPasses<T extends StudentPass>(passes: readonly T[], except?: string): T[] {
  return passes.filter(
    (p) => p.id !== except && (isPendingPass(p.status) || p.status === "APPROVED" || p.status === "ACTIVE"),
  );
}

// ─── Timeline (port of web buildGatePassTimeline) ──────────────────────────

export interface GatePassApproval {
  id: string;
  approver_type: string;
  decision: string;
  reason: string | null;
  created_at: string;
}

/**
 * Built only from stored timestamps: created_at, parent_approved_at (legacy
 * passes that required it), warden_approved_at, the REJECTED
 * gate_pass_approvals row (or updated_at, labelled as such), actual_out_at,
 * actual_in_at and updated_at for CANCELLED / EXPIRED. Mobile adds the
 * overdue / late-return state of the return step.
 */
export interface PassTimelineOptions {
  /**
   * `parent`: third-person wording where the student copy says "your QR"
   * (Phase 5 parent pass detail). Default `student`.
   */
  audience?: "student" | "parent";
  /**
   * The gate flagged the return scan late (`gate_events.is_late`: after the
   * curfew or the pass time). Marks the return step late even when it was
   * before `expected_in_at`.
   */
  isLateEntry?: boolean;
}

export function passTimeline(
  pass: StudentPass,
  t: TFunction,
  fmt: Formatters,
  approvals?: readonly GatePassApproval[],
  now: number = Date.now(),
  options: PassTimelineOptions = {},
): TimelineStep[] {
  const isParent = options.audience === "parent";
  const status = pass.status;
  const steps: TimelineStep[] = [
    {
      key: "submitted",
      title: t("gatePass.steps.submitted"),
      detail: fmt.dateTime(pass.created_at),
      state: "done",
      tone: "brand",
      icon: Send,
    },
  ];

  if (pass.requires_parent_approval) {
    if (pass.parent_approved_at) {
      steps.push({
        key: "parent",
        title: t("gatePass.steps.parentApproved"),
        detail: fmt.dateTime(pass.parent_approved_at),
        state: "done",
        tone: "brand",
        icon: UserCheck,
      });
    } else if (status === "PENDING_PARENT") {
      steps.push({
        key: "parent",
        title: t("gatePass.steps.parentApproval"),
        detail: t("gatePass.steps.waitingApproval"),
        state: "current",
        tone: "warning",
        icon: Clock,
      });
    }
  }

  if (pass.warden_approved_at) {
    steps.push({
      key: "warden",
      title: t("gatePass.steps.wardenApproved"),
      detail: fmt.dateTime(pass.warden_approved_at),
      state: "done",
      tone: "success",
      icon: ShieldCheck,
    });
  } else if (status === "REJECTED") {
    const rejection = approvals?.find((a) => a.decision === "REJECTED");
    steps.push({
      key: "warden",
      title: t("gatePass.steps.rejected"),
      detail: rejection
        ? fmt.dateTime(rejection.created_at)
        : pass.updated_at
          ? t("gatePass.steps.lastUpdated", { time: fmt.dateTime(pass.updated_at) })
          : undefined,
      state: "failed",
    });
  } else if (status === "PENDING_WARDEN" || status === "DRAFT") {
    steps.push({
      key: "warden",
      title: t("gatePass.steps.wardenApproval"),
      detail: t("gatePass.steps.waitingWarden"),
      state: "current",
      tone: "warning",
      icon: Clock,
    });
  } else if (status === "PENDING_PARENT") {
    steps.push({
      key: "warden",
      title: t("gatePass.steps.wardenApproval"),
      detail: t("gatePass.steps.afterAbove"),
      state: "upcoming",
    });
  }

  const pendingFlow = status === "PENDING_WARDEN" || status === "PENDING_PARENT" || status === "DRAFT";

  if (pass.actual_out_at) {
    steps.push({
      key: "out",
      title: t("gatePass.steps.leftHostel"),
      detail: fmt.dateTime(pass.actual_out_at),
      state: "done",
      tone: "success",
      icon: LogOut,
    });
  } else if (status === "APPROVED") {
    const windowOver = isLeaveWindowOver(pass, now);
    steps.push({
      key: "out",
      title: t("gatePass.steps.leave"),
      detail: windowOver
        ? t("gatePass.steps.leaveWindowOver")
        : isParent
          ? t("parentGatePass.steps.scanAtGate")
          : t("gatePass.steps.scanAtGate"),
      state: "current",
      tone: windowOver ? "danger" : "brand",
      icon: windowOver ? TimerOff : LogOut,
    });
  } else if (pendingFlow) {
    steps.push({
      key: "out",
      title: t("gatePass.steps.leave"),
      detail: t("gatePass.steps.afterApproval"),
      state: "upcoming",
    });
  }

  const expectedBy = t("gatePass.steps.expectedBy", { time: fmt.dateTime(pass.expected_in_at) });
  if (pass.actual_in_at) {
    const late = isLateReturn(pass) || options.isLateEntry === true;
    steps.push({
      key: "in",
      title: late ? t("gatePass.steps.returnedLate") : t("gatePass.steps.returned"),
      detail: fmt.dateTime(pass.actual_in_at),
      state: "done",
      tone: late ? "warning" : "info",
      icon: late ? TriangleAlert : LogIn,
    });
  } else if (status === "ACTIVE") {
    const overdue = isOverduePass(pass, now);
    steps.push({
      key: "in",
      title: overdue ? t("gatePass.steps.returnOverdue") : t("gatePass.steps.returnToHostel"),
      detail: expectedBy,
      state: "current",
      tone: overdue ? "danger" : "info",
      icon: overdue ? TriangleAlert : LogIn,
    });
  } else if (pendingFlow || status === "APPROVED") {
    steps.push({
      key: "in",
      title: t("gatePass.steps.returnToHostel"),
      detail: expectedBy,
      state: "upcoming",
    });
  }

  if (status === "CANCELLED") {
    steps.push({
      key: "closed",
      title: t("gatePass.steps.cancelled"),
      detail: pass.updated_at ? fmt.dateTime(pass.updated_at) : undefined,
      state: "done",
      tone: "neutral",
      icon: Ban,
    });
  } else if (status === "EXPIRED") {
    steps.push({
      key: "closed",
      title: t("gatePass.steps.expired"),
      detail: pass.updated_at ? fmt.dateTime(pass.updated_at) : undefined,
      state: "done",
      tone: "neutral",
      icon: TimerOff,
    });
  }

  return steps;
}

// ─── Curfew (web GatePassRulesSheet) ───────────────────────────────────────

/** fn_check_gatepass_curfew falls back to 21:00 when the property has no curfew_time. */
export const DEFAULT_CURFEW = "21:00";

/** `properties.settings.curfew_time` when it is a non-empty string. */
export function readCurfewTime(settings: Json | null | undefined): string | null {
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) return null;
  const v = settings.curfew_time;
  return typeof v === "string" && v ? v : null;
}

/** "21:00" / "21:00:00" → "9:00 pm" in the given locale; null for anything that isn't a valid HH:MM. */
export function formatClockTime(hhmm: string, locale: string): string | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(hhmm.trim());
  if (!m) return null;
  const d = new Date(2000, 0, 1, Number(m[1]), Number(m[2]));
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(d);
}
