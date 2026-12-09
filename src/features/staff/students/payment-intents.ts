/**
 * Unresolved cash-payment intents (record-cash-payment idempotency keys),
 * kept across sheet sessions and screen remounts for the app session, so a
 * retry after an unknown outcome replays on the server instead of recording
 * a second payment.
 *
 * Keyed by user + tenant + student: a key is never offered to a different
 * signed-in user or tenant (the server would refuse it with
 * IDEMPOTENCY_KEY_REUSED). Cleared on every sign-out and workspace switch
 * (src/features/auth/private-files.ts).
 */
export interface PaymentIntent {
  fingerprint: string;
  key: string;
}

const intents = new Map<string, PaymentIntent>();

export function paymentIntentKey(userId: string | null, tenantId: string | null, studentId: string): string {
  return `${userId ?? ""}:${tenantId ?? ""}:${studentId}`;
}

export function getPaymentIntent(key: string): PaymentIntent | undefined {
  return intents.get(key);
}

export function setPaymentIntent(key: string, intent: PaymentIntent): void {
  intents.set(key, intent);
}

export function hasPaymentIntent(key: string): boolean {
  return intents.has(key);
}

/** Drops the intent only if it is still the one this attempt used. */
export function settlePaymentIntent(key: string, idempotencyKey: string): void {
  if (intents.get(key)?.key === idempotencyKey) intents.delete(key);
}

/** Forget every intent (sign-out, workspace switch). Never throws. */
export function resetPaymentIntents(): void {
  intents.clear();
}
