/**
 * Student fees rules, pure (ports of web src/components/student/fees/fee-status.ts,
 * src/lib/invoice-display.ts, StudentRefundHistory and the refund guards).
 *
 * - Money is integer paise everywhere; nothing here recalculates an invoice,
 *   every amount is the stored one.
 * - "Today" is the PROPERTY's calendar day (plan D6), passed in by the caller
 *   (`usePropertyToday`). That is the clock the live daily OVERDUE job uses
 *   (`fn_mark_overdue_invoices`: `due_date < (now() AT TIME ZONE
 *   coalesce(properties.timezone, 'Asia/Kolkata'))::date`). Web `istToday()`
 *   hard-codes IST; the two agree for every property on the default zone
 *   (all live properties today). Deliberate, see docs/MEMORY.md Decisions.
 */
import {
  Ban,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  FlaskConical,
  Undo2,
  type LucideIcon,
} from "lucide-react-native";

import type { Formatters } from "@/lib/format";
import type { TimelineStep } from "@/design/Timeline";
import { isUuid } from "@/lib/uuid";
import type { StatusTone } from "@/theme/status";

// ─── Invoices ───────────────────────────────────────────────────────────────

/** Columns of the student's invoice list (shared by Fees, Home and the tab badge). */
export const STUDENT_INVOICE_COLUMNS =
  "id, invoice_number, issue_date, due_date, billing_period_start, billing_period_end, status, total_paise, paid_paise, balance_paise, currency" as const;

export interface StudentInvoiceRow {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  billing_period_start: string | null;
  billing_period_end: string | null;
  status: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  currency: string;
}

export type FeeFilter = "all" | "paid" | "pending" | "overdue";
export const FEE_FILTERS: readonly FeeFilter[] = ["all", "paid", "pending", "overdue"];

/** Where an invoice sits on the Fees screen. "void" only appears under All. */
export type FeeCategory = "paid" | "pending" | "overdue" | "void";

type InvoiceLike = Pick<StudentInvoiceRow, "status" | "balance_paise" | "due_date">;

/** Something is still owed: any non-cancelled invoice with a balance (web isOutstanding). */
export function isOutstanding(row: Pick<StudentInvoiceRow, "status" | "balance_paise">): boolean {
  return row.status !== "VOID" && row.balance_paise > 0;
}

/**
 * Overdue = still owed AND (flagged OVERDUE by the daily job, or its due date
 * has passed on the property's calendar: the job may not have run yet today).
 */
export function isOverdue(row: InvoiceLike, today: string): boolean {
  if (!isOutstanding(row)) return false;
  return row.status === "OVERDUE" || row.due_date.slice(0, 10) < today;
}

export function feeCategory(row: InvoiceLike, today: string): FeeCategory {
  if (row.status === "VOID") return "void";
  if (isOverdue(row, today)) return "overdue";
  if (isOutstanding(row)) return "pending";
  return "paid";
}

export function matchesFilter(row: InvoiceLike, filter: FeeFilter, today: string): boolean {
  return filter === "all" || feeCategory(row, today) === filter;
}

/** Statuses `easebuzz-create-order` / record_manual_payment accept a payment against. */
export const PAYABLE_INVOICE_STATUSES = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] as const;

/** A student may start an online payment for this invoice (web: canPay && isOutstanding). */
export function isPayable(row: Pick<StudentInvoiceRow, "status" | "balance_paise">): boolean {
  return isOutstanding(row);
}

export type Visual = { tone: StatusTone; icon: LucideIcon; labelKey: string };

/** Friendly invoice status (colour + icon + label), web invoiceStatusPresentation. */
export function invoiceVisual(row: InvoiceLike, today: string): Visual {
  const category = feeCategory(row, today);
  if (category === "void") return { tone: "neutral", icon: Ban, labelKey: "fees.invoiceStatus.cancelled" };
  if (category === "overdue") return { tone: "danger", icon: CircleAlert, labelKey: "fees.invoiceStatus.overdue" };
  if (category === "pending") {
    return row.status === "PARTIALLY_PAID"
      ? { tone: "warning", icon: CircleDashed, labelKey: "fees.invoiceStatus.partiallyPaid" }
      : { tone: "info", icon: Clock, labelKey: "fees.invoiceStatus.pending" };
  }
  if (row.status === "REFUNDED") return { tone: "neutral", icon: Undo2, labelKey: "fees.invoiceStatus.refunded" };
  if (row.status === "PARTIALLY_REFUNDED") {
    return { tone: "info", icon: Undo2, labelKey: "fees.invoiceStatus.partiallyRefunded" };
  }
  if (row.status === "DRAFT") return { tone: "neutral", icon: CircleDashed, labelKey: "fees.invoiceStatus.draft" };
  return { tone: "success", icon: CircleCheck, labelKey: "fees.invoiceStatus.paid" };
}

/** Year an invoice belongs to for the period filter: billing period start, else issue date. */
export function invoiceYear(row: Pick<StudentInvoiceRow, "billing_period_start" | "issue_date">): string {
  return (row.billing_period_start ?? row.issue_date).slice(0, 4);
}

/** Distinct invoice years, newest first. */
export function invoiceYears(rows: readonly StudentInvoiceRow[]): string[] {
  return [...new Set(rows.map(invoiceYear))].sort((a, b) => b.localeCompare(a));
}

/**
 * The billing period as a month ("December 2026"), or a month range across
 * months ("Dec 2026 – Feb 2027"). Null without a billing period. Calendar
 * dates, so no time zone applies.
 */
export function invoicePeriodLabel(
  row: Pick<StudentInvoiceRow, "billing_period_start" | "billing_period_end">,
  locale: string,
): string | null {
  const start = row.billing_period_start;
  if (!start) return null;
  const month = (date: string, style: "long" | "short") =>
    new Intl.DateTimeFormat(locale, { month: style, year: "numeric", timeZone: "UTC" }).format(
      new Date(`${date.slice(0, 10)}T12:00:00Z`),
    );
  const end = row.billing_period_end;
  if (!end || end.slice(0, 7) === start.slice(0, 7)) return month(start, "long");
  return `${month(start, "short")} – ${month(end, "short")}`;
}

const byDueDate = (a: StudentInvoiceRow, b: StudentInvoiceRow) => a.due_date.localeCompare(b.due_date);

/** The Fees hero + "Pay fees" target + "Next due" strip (web StudentFeesScreen summary). */
export function summariseInvoices(rows: readonly StudentInvoiceRow[], today: string) {
  const outstanding = rows.filter(isOutstanding);
  const overdue = outstanding.filter((r) => isOverdue(r, today)).sort(byDueDate);
  const pending = outstanding.filter((r) => !isOverdue(r, today)).sort(byDueDate);
  const upcoming = pending.filter((r) => r.due_date.slice(0, 10) >= today);
  return {
    totalDuePaise: outstanding.reduce((sum, r) => sum + r.balance_paise, 0),
    overdueCount: overdue.length,
    pendingCount: pending.length,
    /** Pay target: the oldest overdue invoice, else the soonest pending one. */
    payTarget: overdue[0] ?? pending[0] ?? null,
    nextDue: upcoming[0] ?? null,
  };
}

// ─── Payments ───────────────────────────────────────────────────────────────

/** Payment statuses that count as money received (a receipt exists for them). */
export const RECEIVED_PAYMENT_STATUSES: readonly string[] = ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"];

export function isReceivedPayment(status: string): boolean {
  return RECEIVED_PAYMENT_STATUSES.includes(status);
}

/** Payment simulation mode (D11): a recorded payment with no real money behind it. */
export function isSimulatedProvider(provider: string | null | undefined): boolean {
  return provider === "simulated";
}

const PAYMENT_VISUAL: Record<string, Visual> = {
  CREATED: { tone: "neutral", icon: Clock, labelKey: "fees.paymentStatus.CREATED" },
  PENDING: { tone: "warning", icon: Clock, labelKey: "fees.paymentStatus.PENDING" },
  AUTHORIZED: { tone: "info", icon: Clock, labelKey: "fees.paymentStatus.AUTHORIZED" },
  CAPTURED: { tone: "success", icon: CircleCheck, labelKey: "fees.paymentStatus.CAPTURED" },
  FAILED: { tone: "danger", icon: CircleX, labelKey: "fees.paymentStatus.FAILED" },
  CANCELLED: { tone: "neutral", icon: Ban, labelKey: "fees.paymentStatus.CANCELLED" },
  PARTIALLY_REFUNDED: { tone: "info", icon: Undo2, labelKey: "fees.paymentStatus.PARTIALLY_REFUNDED" },
  REFUNDED: { tone: "neutral", icon: Undo2, labelKey: "fees.paymentStatus.REFUNDED" },
};

export function paymentVisual(status: string): Visual {
  return PAYMENT_VISUAL[status] ?? { tone: "neutral", icon: Clock, labelKey: "fees.paymentStatus.unknown" };
}

export const TEST_PAYMENT_ICON = FlaskConical;

const PAYMENT_MODES = new Set(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CARD", "NETBANKING", "ONLINE", "OTHER"]);

/** i18n key for a payment mode (unknown modes fall back to "Other"). */
export function paymentModeKey(mode: string): string {
  return `fees.modes.${PAYMENT_MODES.has(mode) ? mode : "OTHER"}`;
}

// ─── Refunds ────────────────────────────────────────────────────────────────

/** Refund statuses that still hold part of the payment (fn_refunds_guard_amount). */
const DEAD_REFUND_STATUSES = new Set(["REJECTED", "CANCELLED", "FAILED"]);

export function isLiveRefund(status: string): boolean {
  return !DEAD_REFUND_STATUSES.has(status);
}

/**
 * Refundable balance of one payment: its amount minus every refund that is
 * still alive (completed or in flight). Same sum as the DB guard and web
 * `initiateRefund`; the DB re-checks it under a lock on insert.
 */
export function refundableBalance(
  amountPaise: number,
  refunds: ReadonlyArray<{ payment_id: string; amount_paise: number; status: string }>,
  paymentId: string,
): number {
  const held = refunds
    .filter((r) => r.payment_id === paymentId && isLiveRefund(r.status))
    .reduce((sum, r) => sum + r.amount_paise, 0);
  return Math.max(0, amountPaise - held);
}

const REFUND_VISUAL: Record<string, Visual> = {
  DRAFT: { tone: "neutral", icon: CircleDashed, labelKey: "fees.refundStatus.DRAFT" },
  PENDING_APPROVAL: { tone: "warning", icon: Clock, labelKey: "fees.refundStatus.PENDING_APPROVAL" },
  PENDING_VERIFICATION: { tone: "warning", icon: Clock, labelKey: "fees.refundStatus.PENDING_VERIFICATION" },
  APPROVED: { tone: "info", icon: CircleCheck, labelKey: "fees.refundStatus.APPROVED" },
  PROCESSING: { tone: "info", icon: Clock, labelKey: "fees.refundStatus.PROCESSING" },
  COMPLETED: { tone: "success", icon: CircleCheck, labelKey: "fees.refundStatus.COMPLETED" },
  REJECTED: { tone: "danger", icon: CircleX, labelKey: "fees.refundStatus.REJECTED" },
  FAILED: { tone: "danger", icon: CircleX, labelKey: "fees.refundStatus.FAILED" },
  CANCELLED: { tone: "neutral", icon: Ban, labelKey: "fees.refundStatus.CANCELLED" },
};

export function refundVisual(status: string): Visual {
  return REFUND_VISUAL[status] ?? { tone: "neutral", icon: Clock, labelKey: "fees.refundStatus.unknown" };
}

export const REFUND_REASON_MIN = 3;
export const REFUND_REASON_MAX = 500;

export interface StudentRefundRow {
  id: string;
  refund_number: string;
  payment_id: string;
  amount_paise: number;
  reason: string;
  status: string;
  decision_reason: string | null;
  initiated_at: string;
  approved_at: string | null;
  requires_deposit_clearance: boolean;
  verified_at: string | null;
  processing_started_at: string | null;
  completed_at: string | null;
  failure_reason: string | null;
  payments: { payment_number: string } | null;
}

/**
 * The refund's lifecycle as timeline steps: requested → (deposit check) →
 * decision → processing → paid out. Times are on the property's clock.
 */
export function refundTimeline(
  r: StudentRefundRow,
  t: (key: string, opts?: Record<string, unknown>) => string,
  fmt: Formatters,
): TimelineStep[] {
  const at = (iso: string | null) => (iso ? fmt.dateTime(iso) : undefined);
  const steps: TimelineStep[] = [
    { key: "requested", title: t("fees.refunds.steps.requested"), detail: at(r.initiated_at), state: "done" },
  ];

  if (r.requires_deposit_clearance) {
    const verified = !!r.verified_at;
    steps.push({
      key: "verified",
      title: t("fees.refunds.steps.verified"),
      detail: at(r.verified_at),
      state: verified ? "done" : r.status === "PENDING_VERIFICATION" ? "current" : "upcoming",
    });
  }

  if (r.status === "REJECTED") {
    steps.push({
      key: "decision",
      title: t("fees.refunds.steps.rejected"),
      detail: [at(r.approved_at), r.decision_reason?.trim()].filter(Boolean).join(" · ") || undefined,
      state: "failed",
    });
    return steps;
  }
  if (r.status === "CANCELLED") {
    steps.push({ key: "cancelled", title: t("fees.refunds.steps.cancelled"), state: "failed" });
    return steps;
  }

  const decided = !!r.approved_at || ["APPROVED", "PROCESSING", "COMPLETED", "FAILED"].includes(r.status);
  steps.push({
    key: "decision",
    title: decided ? t("fees.refunds.steps.approved") : t("fees.refunds.steps.awaitingApproval"),
    detail: [at(r.approved_at), decided ? r.decision_reason?.trim() : undefined].filter(Boolean).join(" · ") || undefined,
    state: decided ? "done" : r.status === "PENDING_APPROVAL" ? "current" : "upcoming",
  });

  const processing = !!r.processing_started_at || ["PROCESSING", "COMPLETED", "FAILED"].includes(r.status);
  steps.push({
    key: "processing",
    title: t("fees.refunds.steps.processing"),
    detail: at(r.processing_started_at),
    state: processing ? (r.status === "PROCESSING" ? "current" : "done") : r.status === "APPROVED" ? "current" : "upcoming",
    tone: "info",
  });

  if (r.status === "FAILED") {
    steps.push({
      key: "failed",
      title: t("fees.refunds.steps.failed"),
      detail: r.failure_reason?.trim() || undefined,
      state: "failed",
    });
  } else {
    steps.push({
      key: "completed",
      title: t("fees.refunds.steps.completed"),
      detail: at(r.completed_at),
      state: r.status === "COMPLETED" ? "done" : "upcoming",
    });
  }
  return steps;
}

// ─── Amount input ───────────────────────────────────────────────────────────

const RUPEES_RE = /^(\d{1,9})(?:\.(\d{1,2}))?$/;

/**
 * "1,250.5" → 125050 paise, exactly (string arithmetic, no float rounding).
 * null for anything that is not a plain positive rupee amount with at most
 * two decimals.
 */
export function parseRupeesToPaise(input: string): number | null {
  const clean = input.replace(/[,\s₹]/g, "");
  const m = RUPEES_RE.exec(clean);
  if (!m) return null;
  const rupees = Number(m[1]);
  const paise = Number((m[2] ?? "").padEnd(2, "0"));
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

/** 125050 → "1250.50" (for prefilling an amount field; never for display). */
export function paiseToInput(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, "0")}`;
}

// ─── Misc ───────────────────────────────────────────────────────────────────

export { isUuid };

/** "Room 101 · Bed A", or null when the invoice is not tied to a bed (web invoiceRoomBed). */
export function invoiceRoomBed(
  row: { allocations?: { rooms: { room_number: string } | null; beds: { code: string } | null } | null },
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  const room = row.allocations?.rooms?.room_number;
  const bed = row.allocations?.beds?.code;
  const parts = [room ? t("fees.detail.room", { room }) : null, bed ? t("fees.detail.bed", { bed }) : null].filter(
    (p): p is string => !!p,
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}
