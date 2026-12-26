/**
 * Refunds seen by staff (role-agnostic: the admin Approvals hub today, the
 * read-only accountant Refunds tab next). Pure rules, no I/O.
 *
 * Web sources: src/components/finance/RefundApprovalList.tsx (pending queue),
 * RefundHistoryPanel.tsx (history), src/lib/finance.functions.ts decideRefund,
 * and the live `fn_approve_refund` (checked read-only 2026-12-08):
 * - HOSTEL_ADMIN of the refund's property only (`is_hostel_admin`);
 * - status PENDING_APPROVAL (or DRAFT) only, row-locked: first decision wins;
 * - APPROVED by the initiator is refused ("Self-approval blocked", maker-
 *   checker; `trg_refund_maker_checker` re-checks it). Rejecting your own
 *   request is allowed;
 * - the reason is optional in the live function until B21 ships; the app
 *   always requires 3–500 characters (contract §B21 "identical before and
 *   after"), as web's approveRefundSchema does.
 * Approval does NOT move money: payout (easebuzz-refund / manual payout)
 * stays on web (V2-PLAN §9).
 */
import { REFUND_REASON_MAX, REFUND_REASON_MIN } from "@/features/fees/model";

export const REFUND_PAGE_SIZE = 20;

/** Pending = still waiting for a decision (web RefundApprovalList); history = every other status. */
export type RefundQueueView = "pending" | "history";
export const REFUND_QUEUE_VIEWS: readonly RefundQueueView[] = ["pending", "history"];

export function parseRefundQueueView(raw: string | string[] | undefined): RefundQueueView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return REFUND_QUEUE_VIEWS.find((v) => v === value) ?? "pending";
}

/**
 * Refunds that still wait: a deposit refund first for clearance (done on web), then for approval. Both are
 * in the Pending list and its count, as on web, so a refund stuck at clearance is never hidden in History.
 */
export const WAITING_REFUND_STATUSES = ["PENDING_VERIFICATION", "PENDING_APPROVAL"] as const;

/** The only status an admin decides from the app (clearance is confirmed on web). */
export const DECIDABLE_REFUND_STATUS = "PENDING_APPROVAL";

export function canDecideRefund(status: string): boolean {
  return status === DECIDABLE_REFUND_STATUS;
}

/** Maker-checker: the person who raised a refund can never approve it. */
export function isOwnRefund(initiatedBy: string, userId: string | null): boolean {
  return userId !== null && initiatedBy === userId;
}

export interface RefundListRow {
  id: string;
  refundNumber: string;
  amountPaise: number;
  reason: string;
  mode: string;
  status: string;
  initiatedAt: string;
  initiatedBy: string;
  approvedAt: string | null;
  decisionReason: string | null;
  studentId: string;
  studentName: string | null;
  admissionNumber: string | null;
}

// ─── People on a refund ─────────────────────────────────────────────────────

/**
 * Who a user id on the refund is. `profiles` is self-only under RLS, so the
 * name comes from the property staff roster or the guardian record when the
 * reader can see them; otherwise only the kind / role is known.
 */
export type RefundActorKind = "you" | "student" | "guardian" | "staff" | "unknown";

export interface RefundActor {
  kind: RefundActorKind;
  name: string | null;
  /** role_assignments.role (HOSTEL_ADMIN, WARDEN, ACCOUNTANT…) when readable. */
  role: string | null;
  /** property_staff.designation when readable. */
  designation: string | null;
}

export const UNKNOWN_ACTOR: RefundActor = { kind: "unknown", name: null, role: null, designation: null };

const KNOWN_ROLES = new Set(["HOSTEL_ADMIN", "WARDEN", "ACCOUNTANT", "SUPER_ADMIN"]);

/** "Priya Sharma · Accountant", "You", "The student", "A staff member". */
export function actorLabel(
  actor: RefundActor,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (actor.kind === "you") return t("refundsAdmin.actor.you");
  if (actor.kind === "student") return actor.name ? t("refundsAdmin.actor.studentNamed", { name: actor.name }) : t("refundsAdmin.actor.student");
  if (actor.kind === "guardian") return actor.name ? t("refundsAdmin.actor.guardianNamed", { name: actor.name }) : t("refundsAdmin.actor.guardian");
  const role = actor.role && KNOWN_ROLES.has(actor.role) ? t(`refundsAdmin.roles.${actor.role}`) : null;
  const detail = actor.designation?.trim() || role;
  if (actor.name) return detail ? `${actor.name} · ${detail}` : actor.name;
  if (role) return role;
  return t("refundsAdmin.actor.staff");
}

// ─── Decision errors ────────────────────────────────────────────────────────

export type RefundDecisionErrorCode =
  | "reasonRequired"
  | "reasonTooLong"
  | "selfApproval"
  | "forbidden"
  | "notPending"
  | "notFound"
  | "notAuthenticated"
  | "generic";

/** A refund decision the server (or the pre-check) refused. `code` maps to `refundsAdmin.errors.*`. */
export class RefundDecisionError extends Error {
  readonly code: RefundDecisionErrorCode;
  constructor(code: RefundDecisionErrorCode, message: string) {
    super(message);
    this.name = "RefundDecisionError";
    this.code = code;
  }
}

const HINT_CODES: Record<string, RefundDecisionErrorCode> = {
  REFUND_REASON_REQUIRED: "reasonRequired",
  REFUND_REASON_TOO_LONG: "reasonTooLong",
  REFUND_SELF_APPROVAL: "selfApproval",
  REFUND_FORBIDDEN: "forbidden",
  REFUND_NOT_PENDING: "notPending",
  REFUND_NOT_FOUND: "notFound",
  NOT_AUTHENTICATED: "notAuthenticated",
};

/**
 * Maps a `fn_approve_refund` error to a code. After B21 the function sets
 * `hint` (contract §0.3); before it only the English message exists, so the
 * message prefixes (unchanged by B21) are matched too.
 */
export function refundDecisionErrorCode(error: { message?: string | null; hint?: string | null }): RefundDecisionErrorCode {
  const hint = error.hint ?? "";
  const byHint = HINT_CODES[hint];
  if (byHint) return byHint;
  const message = error.message ?? "";
  if (message.startsWith("Self-approval blocked")) return "selfApproval";
  if (message.startsWith("Only HOSTEL_ADMIN")) return "forbidden";
  if (message.startsWith("Refund is not pending approval")) return "notPending";
  if (message.startsWith("Refund not found")) return "notFound";
  if (message.startsWith("Not authenticated")) return "notAuthenticated";
  if (message.startsWith("A reason is required")) return "reasonRequired";
  if (message.startsWith("The reason must be at most")) return "reasonTooLong";
  return "generic";
}

/** Client-side mirror of B21 (3–500 characters after trimming). */
export function checkRefundReason(reason: string): RefundDecisionErrorCode | null {
  const trimmed = reason.trim();
  if (trimmed.length < REFUND_REASON_MIN) return "reasonRequired";
  if (trimmed.length > REFUND_REASON_MAX) return "reasonTooLong";
  return null;
}

/** Localized text for a decision error (falls back to the server's safe English for `generic`). */
export function refundDecisionErrorText(
  e: unknown,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (e instanceof RefundDecisionError) {
    return e.code === "generic" && e.message ? e.message : t(`refundsAdmin.errors.${e.code}`);
  }
  return t("common.errorGeneric");
}

// ─── Payment balance ────────────────────────────────────────────────────────

/** Statuses that still hold part of the payment (same set as fn_refunds_guard_amount). */
const RELEASED_STATUSES = new Set(["REJECTED", "CANCELLED", "FAILED"]);

export interface PaymentRefundSplit {
  /** Every other live refund on the payment (requested, approved, processing, completed). */
  otherHeldPaise: number;
  /** Already paid out (COMPLETED) on the payment, this refund excluded. */
  completedPaise: number;
  /** What would be left after this refund, if it goes through. */
  remainingAfterPaise: number;
}

export function paymentRefundSplit(
  paymentAmountPaise: number,
  thisRefund: { id: string; amountPaise: number; status: string },
  others: ReadonlyArray<{ id: string; amountPaise: number; status: string }>,
): PaymentRefundSplit {
  const rest = others.filter((r) => r.id !== thisRefund.id);
  const otherHeldPaise = rest.filter((r) => !RELEASED_STATUSES.has(r.status)).reduce((s, r) => s + r.amountPaise, 0);
  const completedPaise = rest.filter((r) => r.status === "COMPLETED").reduce((s, r) => s + r.amountPaise, 0);
  const thisHeld = RELEASED_STATUSES.has(thisRefund.status) ? 0 : thisRefund.amountPaise;
  return {
    otherHeldPaise,
    completedPaise,
    remainingAfterPaise: Math.max(0, paymentAmountPaise - otherHeldPaise - thisHeld),
  };
}
