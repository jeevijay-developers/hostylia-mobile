/**
 * Student fees data (web src/components/student/fees/use*.ts, FeeDetailsSheet,
 * PaymentHistorySheet, StudentRefundHistory, StudentRefundRequestForm).
 *
 * Every read is the student's own row under RLS (`invoices_student_read`,
 * `payments_student_read`, `refunds_student_read`; all need finance view +
 * KYC verified). Keys: `feesKeys` (`[tenantId, studentId, "fees", …]`).
 *
 * Writes:
 * - Paying never writes from the client: `easebuzz-create-order` (Edge
 *   Function) creates the order, and only the hash-verified Easebuzz webhook records
 *   the payment. `usePaymentConfirmation` polls for that webhook row.
 * - Refund request (D7): a direct RLS insert (`refunds_student_insert`), the
 *   path the contract allows ONLY once B20 (ownership guard) is deployed. The
 *   screen checks the B20 capability before offering it.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useEffect, useId, useRef, useState } from "react";

import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { TablesInsert } from "@/lib/db.types";
import { useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

import { feesKeys, isFeesQueryKey } from "./keys";
import {
  RECEIVED_PAYMENT_STATUSES,
  STUDENT_INVOICE_COLUMNS,
  isUuid,
  type StudentInvoiceRow,
  type StudentRefundRow,
} from "./model";

/** Latest payments shown (web PAYMENT_LIMIT): a safety bound, not a page. */
export const PAYMENT_LIMIT = 50;
/** Latest refunds shown (web StudentRefundHistory). */
export const REFUND_LIMIT = 100;

// ─── Invoices ───────────────────────────────────────────────────────────────

/** The student's invoices, newest issue first (Fees, Home dues card, tab badge share it). */
export function useStudentInvoices(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: feesKeys.invoices(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentInvoiceRow[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("invoices")
        .select(STUDENT_INVOICE_COLUMNS)
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .order("issue_date", { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

const INVOICE_DETAIL_COLUMNS =
  "id, invoice_number, issue_date, due_date, billing_period_start, billing_period_end, status, subtotal_paise, discount_paise, tax_paise, late_fee_paise, total_paise, paid_paise, refunded_paise, deposit_adjusted_paise, balance_paise, notes, void_reason, currency, allocations(rooms(room_number), beds(code))" as const;

/**
 * One invoice's stored amounts (web FeeDetailsSheet). Fee-plan components are
 * staff-only under RLS, so the breakdown is the invoice's own subtotal /
 * discount / tax / late fee. `null` = not found or not the student's own.
 */
export function useStudentInvoice(studentId: string | null | undefined, invoiceId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const valid = isUuid(invoiceId);
  return useQuery({
    queryKey: feesKeys.invoice(tenantId, studentId, valid ? invoiceId : ""),
    enabled: !!studentId && valid,
    queryFn: async () => {
      if (!studentId || !isUuid(invoiceId)) return null;
      const { data, error } = await supabase
        .from("invoices")
        .select(INVOICE_DETAIL_COLUMNS)
        .eq("id", invoiceId)
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export type StudentInvoiceDetail = NonNullable<ReturnType<typeof useStudentInvoice>["data"]>;

// ─── Payments ───────────────────────────────────────────────────────────────

const PAYMENT_COLUMNS =
  "id, invoice_id, payment_number, amount_paise, mode, status, paid_at, created_at, provider, invoices(invoice_number)" as const;

/** The student's payments, newest first (Payment history, Receipts, invoice detail). */
export function useStudentPayments(studentId: string | null | undefined, enabled = true) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: feesKeys.payments(tenantId, studentId),
    enabled: !!studentId && enabled,
    queryFn: async () => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("payments")
        .select(PAYMENT_COLUMNS)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(PAYMENT_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export type StudentPaymentRow = NonNullable<ReturnType<typeof useStudentPayments>["data"]>[number];

const PAYMENT_DETAIL_COLUMNS =
  "id, payment_number, amount_paise, mode, status, offline_reference, provider_payment_ref, cheque_date, notes, paid_at, created_at, provider, invoice_id, invoices(invoice_number, billing_period_start, billing_period_end, total_paise, paid_paise, balance_paise, status)" as const;

/** One payment (receipt detail). `null` = not found or not the student's own. */
export function useStudentPayment(studentId: string | null | undefined, paymentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const valid = isUuid(paymentId);
  return useQuery({
    queryKey: feesKeys.payment(tenantId, studentId, valid ? paymentId : ""),
    enabled: !!studentId && valid,
    queryFn: async () => {
      if (!studentId || !isUuid(paymentId)) return null;
      const { data, error } = await supabase
        .from("payments")
        .select(PAYMENT_DETAIL_COLUMNS)
        .eq("id", paymentId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export type StudentPaymentDetail = NonNullable<ReturnType<typeof useStudentPayment>["data"]>;

// ─── Webhook confirmation ───────────────────────────────────────────────────

/** Poll delays after checkout: quick at first, then backing off (ms). */
const CONFIRM_DELAYS = [2_000, 3_000, 4_000, 5_000, 8_000, 10_000, 15_000] as const;
/** After this long without a webhook row, show "still confirming" (the poll stops). */
export const CONFIRM_TIMEOUT_MS = 90_000;

export type ConfirmedPayment = { id: string; payment_number: string; amount_paise: number; provider: string | null };

export type ConfirmationState =
  | { kind: "idle" }
  | { kind: "confirming" }
  | { kind: "confirmed"; payment: ConfirmedPayment }
  | { kind: "timeout" };

/**
 * Waits for the hash-verified `easebuzz-webhook` to record the payment for one
 * order. The checkout callback is NEVER proof of payment: this only reports
 * "confirmed" once a `payments` row with that `payment_order_id` and a
 * received status is readable under RLS. Polls with backoff, and also
 * re-checks at once when the invoice row changes (invoices are in the
 * realtime publication; payments are not). Stops after
 * `CONFIRM_TIMEOUT_MS` with `timeout`; `checkAgain()` restarts the wait.
 */
export function usePaymentConfirmation(
  studentId: string | null | undefined,
  order: { paymentOrderId: string; invoiceId: string } | null,
) {
  const tenantId = useActiveTenantId();
  const qc = useQueryClient();
  const instanceId = useId();
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const orderId = order?.paymentOrderId ?? null;
  const invoiceId = order?.invoiceId ?? null;

  useEffect(() => {
    if (orderId) setStartedAt(Date.now());
  }, [orderId]);

  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    setTimedOut(false);
    if (!orderId) return;
    const timer = setTimeout(() => setTimedOut(true), Math.max(0, startedAt + CONFIRM_TIMEOUT_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [orderId, startedAt]);

  const q = useQuery({
    queryKey: feesKeys.confirmation(tenantId, studentId, orderId ?? ""),
    enabled: !!studentId && isUuid(orderId),
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<ConfirmedPayment | null> => {
      if (!studentId || !isUuid(orderId)) return null;
      const { data, error } = await supabase
        .from("payments")
        .select("id, payment_number, amount_paise, provider")
        .eq("payment_order_id", orderId)
        .eq("student_id", studentId)
        .in("status", [...RECEIVED_PAYMENT_STATUSES])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
    refetchInterval: (query) => {
      if (query.state.data) return false;
      if (Date.now() - startedAt >= CONFIRM_TIMEOUT_MS) return false;
      const n = query.state.dataUpdateCount + query.state.errorUpdateCount;
      return CONFIRM_DELAYS[Math.min(n, CONFIRM_DELAYS.length - 1)];
    },
  });

  const { refetch } = q;
  // Closed in the background (a UPI app switch longer than the grace);
  // resuming re-checks at once.
  const isActive = useRealtimeGate(() => {
    if (orderId) void refetch();
  });
  // The webhook also recalculates the invoice: re-check at once when it changes.
  useEffect(() => {
    if (!invoiceId || !orderId || !isActive) return;
    const channel = supabase
      .channel(`fees-confirm-${invoiceId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "invoices", filter: `id=eq.${invoiceId}` },
        () => void refetch(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, invoiceId, isActive, orderId, refetch]);

  const confirmed = q.data ?? null;
  useEffect(() => {
    if (!confirmed) return;
    // Invoice balance, payment history and (first payment) the allocation changed.
    void qc.invalidateQueries({ predicate: (query) => isFeesQueryKey(query.queryKey) });
    void qc.invalidateQueries({ queryKey: ["student-self"] });
  }, [confirmed, qc]);

  let state: ConfirmationState;
  if (!order) state = { kind: "idle" };
  else if (confirmed) state = { kind: "confirmed", payment: confirmed };
  else if (timedOut) state = { kind: "timeout" };
  else state = { kind: "confirming" };

  return {
    state,
    checkAgain: () => {
      setStartedAt(Date.now());
      void refetch();
    },
  };
}

// ─── Refunds ────────────────────────────────────────────────────────────────

const REFUND_COLUMNS =
  "id, refund_number, payment_id, amount_paise, reason, status, decision_reason, initiated_at, approved_at, requires_deposit_clearance, verified_at, processing_started_at, completed_at, failure_reason, payments(payment_number)" as const;

/** The student's refund requests, newest first (web StudentRefundHistory). */
export function useStudentRefunds(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: feesKeys.refunds(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentRefundRow[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("refunds")
        .select(REFUND_COLUMNS)
        .eq("student_id", studentId)
        .order("initiated_at", { ascending: false })
        .limit(REFUND_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * Payments a student may ask to refund (web StudentRefundRequestForm): own,
 * CAPTURED, not simulated (`provider` null or anything but "simulated").
 * The refundable balance is computed against the live refunds list.
 */
export function useRefundablePayments(studentId: string | null | undefined, enabled: boolean) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: feesKeys.refundablePayments(tenantId, studentId),
    enabled: !!studentId && enabled,
    queryFn: async () => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("payments")
        .select("id, tenant_id, property_id, student_id, payment_number, amount_paise, paid_at, created_at, mode")
        .eq("student_id", studentId)
        .eq("status", "CAPTURED")
        .or("provider.is.null,provider.neq.simulated")
        .order("created_at", { ascending: false })
        .limit(REFUND_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export type RefundablePayment = NonNullable<ReturnType<typeof useRefundablePayments>["data"]>[number];

export type RefundErrorCode = "exceeds" | "simulated" | "notCaptured" | "mismatch" | "forbidden" | "reason" | "generic";

/** A refund request the database refused, mapped to a `fees.refunds.errors.*` key. */
export class RefundRequestError extends Error {
  readonly code: RefundErrorCode;
  constructor(code: RefundErrorCode, message: string) {
    super(message);
    this.name = "RefundRequestError";
    this.code = code;
  }
}

function refundErrorCode(error: { code?: string; message: string; hint?: string }): RefundErrorCode {
  const msg = error.message;
  if (error.hint === "REFUND_PAYMENT_MISMATCH" || error.hint === "REFUND_ALLOCATION_MISMATCH") return "mismatch";
  if (/exceeds the refundable/i.test(msg)) return "exceeds";
  if (/simulated payment/i.test(msg)) return "simulated";
  if (/only a captured payment/i.test(msg) || /payment not found/i.test(msg)) return "notCaptured";
  if (error.code === "42501" || /row-level security/i.test(msg)) return "forbidden";
  if (error.code === "23514" && /reason/i.test(msg)) return "reason";
  return "generic";
}

/**
 * Student refund request (contract B20 "Student refund request"): a direct
 * insert, every id taken from the student's own payment row; the DB fills
 * `refund_number`, re-checks ownership (B20), the balance (under a lock) and
 * writes the audit row (`trg_refunds_audit`). No optimistic update.
 *
 * B24: one `client_request_id` per intent (same payment + amount + reason keeps
 * the key until it succeeds), so a retry after a lost response is answered as a
 * replay (23505 / REFUND_IDEMPOTENT_REPLAY, DETAIL = the first refund's id) and
 * returns that refund instead of a second request or a misleading "exceeds".
 */
export function useRequestRefund(studentId: string | null | undefined) {
  const qc = useQueryClient();
  const keyed = useBackendCapability("B24").status === "available";
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  return useMutation({
    mutationFn: async (input: { payment: RefundablePayment; amountPaise: number; reason: string }) => {
      const { data: auth } = await supabase.auth.getSession();
      const uid = auth.session?.user.id;
      if (!uid || !studentId || input.payment.student_id !== studentId) {
        throw new RefundRequestError("forbidden", "Not allowed");
      }
      const fingerprint = `${input.payment.id}:${input.amountPaise}:${input.reason.trim()}`;
      if (intent.current?.fingerprint !== fingerprint) intent.current = { fingerprint, key: randomUUID() };
      const requestKey = intent.current.key;
      const row: TablesInsert<"refunds"> = {
        tenant_id: input.payment.tenant_id,
        property_id: input.payment.property_id,
        student_id: input.payment.student_id,
        payment_id: input.payment.id,
        refund_number: "",
        amount_paise: input.amountPaise,
        reason: input.reason.trim(),
        mode: "ORIGINAL_METHOD",
        status: "PENDING_APPROVAL",
        initiated_by: uid,
        allocation_id: null,
        requires_deposit_clearance: false,
      };
      // `client_request_id` is not in db.types.ts until types are regenerated after B24.
      const payload = keyed ? ({ ...row, client_request_id: requestKey } as TablesInsert<"refunds">) : row;
      const { data, error } = await supabase.from("refunds").insert(payload).select("id, refund_number").single();
      if (error?.hint === "REFUND_IDEMPOTENT_REPLAY" && error.details) {
        const { data: existing, error: readErr } = await supabase
          .from("refunds")
          .select("id, refund_number")
          .eq("id", error.details)
          .maybeSingle();
        if (existing && !readErr) {
          intent.current = null;
          return existing;
        }
      }
      if (error) throw new RefundRequestError(refundErrorCode(error), error.message);
      intent.current = null;
      return data;
    },
    onSettled: () => {
      void qc.invalidateQueries({ predicate: (query) => isFeesQueryKey(query.queryKey) });
    },
  });
}
