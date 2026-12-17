/**
 * Query keys of the student Fees domain (plan §3: `[tenantId, studentId, domain, …]`).
 *
 * Kept in its own import-free file so `src/lib/notifications.ts` (which
 * invalidates fees on REFUND_* / PAYMENT_* / FEE_* rows) and the agreement
 * gate can match them without importing the queries module.
 */
export const FEES_DOMAIN = "fees";

type Id = string | null | undefined;

export const feesKeys = {
  /** Every fees read of one student (list, detail, payments, refunds). */
  all: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, FEES_DOMAIN] as const,
  invoices: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "invoices"] as const,
  invoice: (tenantId: string | null, studentId: Id, invoiceId: string) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "invoice", invoiceId] as const,
  payments: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "payments"] as const,
  payment: (tenantId: string | null, studentId: Id, paymentId: string) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "payment", paymentId] as const,
  refunds: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "refunds"] as const,
  refundablePayments: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "refundable-payments"] as const,
  /** Webhook confirmation poll for one Easebuzz checkout (never cached across intents). */
  confirmation: (tenantId: string | null, studentId: Id, paymentOrderId: string) =>
    [tenantId, studentId ?? null, FEES_DOMAIN, "confirmation", paymentOrderId] as const,
};

/** Matches every fees query of any student / tenant. */
export function isFeesQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === FEES_DOMAIN;
}

/** Notification event types after which the student's fees may have changed. */
export function isFeesEvent(eventType: string): boolean {
  return eventType.startsWith("REFUND_") || eventType.startsWith("PAYMENT_") || eventType.startsWith("FEE_");
}
