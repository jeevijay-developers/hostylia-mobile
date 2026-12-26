/**
 * Paying an invoice: checkout from `easebuzz-create-order`, then Easebuzz's
 * hosted payment page inside the in-app WebView (`WebCheckoutModal`), which
 * hands UPI intents to the OS. No native SDK, so it works in every build,
 * Expo Go included.
 *
 * The checkout result is NEVER proof of payment: success only starts the
 * "confirming" wait (`usePaymentConfirmation`) for the hash-verified webhook row.
 */
import { FunctionsHttpError } from "@supabase/supabase-js";

import { functionErrorMessage } from "@/lib/db.pending";
import { appEnv } from "@/lib/sentry";
import { supabase } from "@/lib/supabase";

// ─── Order (easebuzz-create-order) ──────────────────────────────────────────

export type PaymentOrder = {
  /** Easebuzz hosted payment page for this checkout. */
  pay_url: string;
  txnid: string;
  amount_paise: number;
  currency: string;
  payment_order_id: string;
};

/**
 * - `order`: open checkout; success is confirmed only by the webhook.
 * - `simulated`: the tenant has payment simulation mode on (D11). The Edge
 *   Function already recorded a CAPTURED `provider='simulated'` payment; no
 *   real money moved.
 */
export type CreateOrderResult =
  | { kind: "order"; order: PaymentOrder }
  | { kind: "simulated"; paymentId: string; paymentNumber: string | null; amountPaise: number };

export type PayErrorCode =
  | "kyc"
  | "forbidden"
  | "paid"
  | "rateLimited"
  | "unavailable"
  | "notFound"
  | "phone"
  | "confirming"
  | "notPayable"
  | "generic";

/** `easebuzz-create-order` refused; `code` maps to `fees.pay.errors.*`, `message` is its English text. */
export class PayError extends Error {
  readonly code: PayErrorCode;
  constructor(code: PayErrorCode, message: string) {
    super(message);
    this.name = "PayError";
    this.code = code;
  }
}

function readString(obj: object, key: string): string | null {
  const v: unknown = Reflect.get(obj, key);
  return typeof v === "string" && v.length > 0 ? v : null;
}

function readNumber(obj: object, key: string): number | null {
  const v: unknown = Reflect.get(obj, key);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * `easebuzz-create-order` statuses → copy. A 409 is NOT always "paid":
 * - "Payment simulation is not allowed with live payments." (REL-1): the
 *   tenant still has simulation mode on while the server runs the LIVE gateway, so
 *   nothing was charged or recorded → "unavailable" (pay at the office);
 * - "This invoice already has a simulated payment recorded.": the invoice was
 *   already settled by a test payment → "paid";
 * - "This invoice can no longer be paid online.": voided or removed meanwhile
 *   → "notPayable";
 * - "A payment for this invoice is being confirmed. …": another checkout for it
 *   is still pending at the gateway → "confirming".
 * Any other 409 is unknown → "generic" rather than a false "already paid".
 */
function payErrorCode(status: number | null, message: string): PayErrorCode {
  if (status === 403 && /kyc/i.test(message)) return "kyc";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 429) return "rateLimited";
  if (status === 502 || status === 503 || status === 504) return "unavailable";
  if (status === 400 && /already paid/i.test(message)) return "paid";
  if (status === 409 && /not allowed with live/i.test(message)) return "unavailable";
  if (status === 422 && /mobile number/i.test(message)) return "phone";
  if (status === 409 && /already has a simulated payment/i.test(message)) return "paid";
  if (status === 409 && /no longer be paid/i.test(message)) return "notPayable";
  if (status === 409 && /being confirmed/i.test(message)) return "confirming";
  return "generic";
}

/**
 * Opens a fresh Easebuzz checkout for one invoice. Same function as web
 * `createPaymentOrder` → `easebuzz-create-order`, with `client: "app"` so the
 * hosted page returns to the URL the WebView watches (B17: the error envelope
 * stays `{ error }`).
 */
export async function createPaymentOrder(invoiceId: string): Promise<CreateOrderResult> {
  const { data, error } = await supabase.functions.invoke<unknown>("easebuzz-create-order", {
    body: { invoice_id: invoiceId, client: "app" },
  });
  if (error) {
    const message = await functionErrorMessage(error);
    const ctx: unknown = error instanceof FunctionsHttpError ? error.context : null;
    const status = ctx instanceof Response ? ctx.status : null;
    throw new PayError(payErrorCode(status, message), message);
  }
  if (typeof data !== "object" || data === null) {
    throw new PayError("generic", "Payment order could not be created.");
  }
  if (Reflect.get(data, "simulated") === true) {
    const paymentId = readString(data, "payment_id");
    if (!paymentId) throw new PayError("generic", "Payment order could not be created.");
    return {
      kind: "simulated",
      paymentId,
      paymentNumber: readString(data, "payment_number"),
      amountPaise: readNumber(data, "amount_paise") ?? 0,
    };
  }
  const payUrl = readString(data, "pay_url");
  const txnid = readString(data, "txnid");
  const amountPaise = readNumber(data, "amount_paise");
  const paymentOrderId = readString(data, "payment_order_id");
  if (!payUrl || !/^https:\/\/(test)?pay\.easebuzz\.in\//.test(payUrl) || !txnid || !amountPaise || !paymentOrderId) {
    throw new PayError("generic", readString(data, "error") ?? "Payment order could not be created.");
  }
  return {
    kind: "order",
    order: {
      pay_url: payUrl,
      txnid,
      amount_paise: amountPaise,
      currency: readString(data, "currency") ?? "INR",
      payment_order_id: paymentOrderId,
    },
  };
}

// ─── Reconcile (easebuzz-reconcile) ─────────────────────────────────────────

const RECONCILE_TIMEOUT_MS = 10_000;

/** What the gateway says about one checkout; `null` = no information. */
export type ReconcileAnswer = "paid" | "failed" | "pending" | null;

/**
 * Asks the server to look this checkout up at Easebuzz and record it when it
 * was paid, for a webhook that is late or lost. Never proof for the payer:
 * "paid" only means the `payments` row can be read now. Every error (rate
 * limit, offline, function not deployed) is `null`: keep waiting for the row.
 */
export async function reconcileCheckout(paymentOrderId: string): Promise<ReconcileAnswer> {
  try {
    const { data, error } = await supabase.functions.invoke<unknown>("easebuzz-reconcile", {
      body: { payment_order_id: paymentOrderId },
      timeout: RECONCILE_TIMEOUT_MS,
    });
    if (error || typeof data !== "object" || data === null) return null;
    const state = readString(data, "state");
    return state === "paid" || state === "failed" || state === "pending" ? state : null;
  } catch {
    return null;
  }
}

/**
 * Simulation mode must never look like a real success in a production build
 * (D11): production shows a warning instead of the "test payment" sheet.
 */
export const isProductionBuild = appEnv === "production";

/**
 * How checkout ended. `cancelled` and `failed` come only from the gateway's
 * return URL; `closed` is every other end (the payer left, the page died), where
 * a UPI app may still complete the payment.
 */
export type CheckoutOutcome =
  | { kind: "submitted" }
  | { kind: "closed" }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string | null };
