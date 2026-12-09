/**
 * Paying an invoice (V17): order from `razorpay-create-order`, checkout in
 * the native Razorpay SDK (UPI intent on Android via the `<queries>` plugin,
 * LSApplicationQueriesSchemes on iOS).
 *
 * The checkout result is NEVER proof of payment: success only starts the
 * "confirming" wait (`usePaymentConfirmation`) for the signed webhook row.
 *
 * Native module availability: Expo Go and any build made before the module
 * was added have no `RNRazorpayCheckout`. Importing the package there throws
 * on iOS (`new NativeEventEmitter(null)`), so it is only imported after the
 * module is found, and the import itself is guarded.
 */
import { FunctionsHttpError } from "@supabase/supabase-js";
import { isRunningInExpoGo } from "expo";
import { NativeModules, Platform, TurboModuleRegistry, type TurboModule } from "react-native";

import { functionErrorMessage } from "@/lib/db.pending";
import { appEnv } from "@/lib/sentry";
import { supabase } from "@/lib/supabase";

// ─── Order (razorpay-create-order) ──────────────────────────────────────────

export type RazorpayOrder = {
  order_id: string;
  key_id: string;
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
  | { kind: "order"; order: RazorpayOrder }
  | { kind: "simulated"; paymentId: string; paymentNumber: string | null; amountPaise: number };

export type PayErrorCode = "kyc" | "forbidden" | "paid" | "rateLimited" | "unavailable" | "notFound" | "generic";

/** `razorpay-create-order` refused; `code` maps to `fees.pay.errors.*`, `message` is its English text. */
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
 * `razorpay-create-order` statuses → copy. A 409 is NOT always "paid":
 * - "Payment simulation is not allowed with live Razorpay keys." (REL-1): the
 *   tenant still has simulation mode on while the server holds LIVE keys, so
 *   nothing was charged or recorded → "unavailable" (pay at the office);
 * - "This invoice already has a simulated payment recorded.": the invoice was
 *   already settled by a test payment → "paid".
 * Any other 409 is unknown → "generic" rather than a false "already paid".
 */
function payErrorCode(status: number | null, message: string): PayErrorCode {
  if (status === 403 && /kyc/i.test(message)) return "kyc";
  if (status === 403) return "forbidden";
  if (status === 404) return "notFound";
  if (status === 429) return "rateLimited";
  if (status === 503) return "unavailable";
  if (status === 400 && /already paid/i.test(message)) return "paid";
  if (status === 409 && /not allowed with live/i.test(message)) return "unavailable";
  if (status === 409 && /already has a simulated payment/i.test(message)) return "paid";
  return "generic";
}

/**
 * Creates (or reuses: the function reuses a PENDING order for the same
 * balance) the Razorpay order for one invoice. Request/response shape of
 * web `createRazorpayOrder` → `razorpay-create-order` (B17: the error
 * envelope stays `{ error }`).
 */
export async function createRazorpayOrder(invoiceId: string): Promise<CreateOrderResult> {
  const { data, error } = await supabase.functions.invoke<unknown>("razorpay-create-order", {
    body: { invoice_id: invoiceId },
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
  const orderId = readString(data, "order_id");
  const keyId = readString(data, "key_id");
  const amountPaise = readNumber(data, "amount_paise");
  const paymentOrderId = readString(data, "payment_order_id");
  if (!orderId || !keyId || !amountPaise || !paymentOrderId) {
    throw new PayError("generic", readString(data, "error") ?? "Payment order could not be created.");
  }
  return {
    kind: "order",
    order: {
      order_id: orderId,
      key_id: keyId,
      amount_paise: amountPaise,
      currency: readString(data, "currency") ?? "INR",
      payment_order_id: paymentOrderId,
    },
  };
}

/**
 * Simulation mode must never look like a real success in a production build
 * (D11): production shows a warning instead of the "test payment" sheet.
 */
export const isProductionBuild = appEnv === "production";

// ─── Native checkout (react-native-razorpay) ────────────────────────────────

/** The native Razorpay module is linked into this binary (not Expo Go). */
export function hasNativeRazorpay(): boolean {
  if (Platform.OS === "web" || isRunningInExpoGo()) return false;
  try {
    const turbo = TurboModuleRegistry.get<TurboModule>("RNRazorpayCheckout");
    const legacy: unknown = Reflect.get(NativeModules, "RNRazorpayCheckout");
    const emitter: unknown = Reflect.get(NativeModules, "RazorpayEventEmitter");
    return turbo !== null || (legacy !== undefined && legacy !== null && emitter !== undefined);
  } catch {
    return false;
  }
}

export type CheckoutOutcome =
  | { kind: "submitted" }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string | null };

function errorField(err: unknown, key: string): unknown {
  return typeof err === "object" && err !== null ? Reflect.get(err, key) : undefined;
}

/**
 * Razorpay reports a user cancel as an error: Android `Checkout.PAYMENT_CANCELED`
 * (0), iOS code 2, and a "payment_cancelled" reason / "cancelled" text in the
 * description on both (the description is sometimes a JSON string).
 */
function isCancel(err: unknown): boolean {
  const code = errorField(err, "code");
  const description = errorField(err, "description");
  const reason = errorField(err, "reason");
  const text = `${typeof description === "string" ? description : ""} ${typeof reason === "string" ? reason : ""}`;
  if (/cancel/i.test(text)) return true;
  if (Platform.OS === "android" && code === 0) return true;
  return Platform.OS === "ios" && code === 2;
}

function failureMessage(err: unknown): string | null {
  const description = errorField(err, "description");
  if (typeof description !== "string" || description.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(description);
    const inner = errorField(errorField(parsed, "error"), "description");
    return typeof inner === "string" && inner.length > 0 ? inner : null;
  } catch {
    return description.length <= 200 ? description : null;
  }
}

/**
 * Opens the native checkout for an order. Resolves with what the SDK
 * reported, which is only a hint for the UI: `submitted` starts the webhook
 * wait, `cancelled` / `failed` re-read the fees (a UPI app may still have
 * completed the payment). Throws only when the module cannot be loaded.
 */
export async function openNativeCheckout(
  order: RazorpayOrder,
  options: {
    description: string;
    themeColor: string;
    prefill?: { name?: string; email?: string; contact?: string };
  },
): Promise<CheckoutOutcome> {
  const mod = await import("react-native-razorpay");
  const RazorpayCheckout = mod.default;
  try {
    await RazorpayCheckout.open({
      key: order.key_id,
      amount: order.amount_paise,
      currency: order.currency || "INR",
      order_id: order.order_id,
      name: "Hostylia",
      description: options.description,
      prefill: {
        name: options.prefill?.name ?? "",
        email: options.prefill?.email ?? "",
        contact: options.prefill?.contact ?? "",
      },
      theme: { color: options.themeColor },
    });
    return { kind: "submitted" };
  } catch (err: unknown) {
    if (isCancel(err)) return { kind: "cancelled" };
    return { kind: "failed", message: failureMessage(err) };
  }
}
