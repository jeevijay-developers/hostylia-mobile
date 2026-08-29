/**
 * Student fee payment + receipt helpers.
 * Order creation goes through Edge `razorpay-create-order`.
 * Payment success is webhook-only — never trust the checkout callback as paid.
 */
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Linking } from "react-native";

import { formatInr, formatDate } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

export type RazorpayOrder = {
  order_id: string;
  key_id: string;
  amount_paise: number;
  currency: string;
  payment_order_id: string;
};

export type CheckoutPrefill = {
  name?: string;
  email?: string;
  contact?: string;
};

/** Public key id — Edge returns the live one; env is a test fallback. */
export function razorpayKeyId(fromOrder?: string | null): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID?.trim();
  const key = (fromOrder ?? fromEnv ?? "").trim();
  return key || null;
}

export async function createStudentRazorpayOrder(
  invoiceId: string,
): Promise<RazorpayOrder> {
  const { data, error } = await supabase.functions.invoke("razorpay-create-order", {
    body: { invoice_id: invoiceId },
  });
  if (error) throw new Error(error.message);
  const order = data as RazorpayOrder | null;
  if (!order?.order_id || !order.amount_paise) {
    throw new Error(
      typeof data === "object" && data && "error" in data
        ? String((data as { error: string }).error)
        : "Payment order could not be created.",
    );
  }
  const key_id = razorpayKeyId(order.key_id);
  if (!key_id) {
    throw new Error(
      "Razorpay key missing. Set EXPO_PUBLIC_RAZORPAY_KEY_ID or configure Edge secrets.",
    );
  }
  return { ...order, key_id };
}

type PaymentRow = {
  id: string;
  payment_number: string | null;
  amount_paise: number;
  paid_at: string | null;
  mode: string | null;
  status: string;
};

async function paymentsForInvoice(invoiceId: string): Promise<PaymentRow[]> {
  const { data, error } = await supabase
    .from("payments")
    .select("id, payment_number, amount_paise, paid_at, mode, status")
    .eq("invoice_id", invoiceId)
    .eq("status", "CAPTURED")
    .order("paid_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PaymentRow[];
}

async function signedReceiptUrl(paymentId: string): Promise<string | null> {
  const { data: doc, error } = await supabase
    .from("documents")
    .select("storage_bucket, storage_path")
    .eq("owner_type", "RECEIPT")
    .eq("owner_id", paymentId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!doc?.storage_bucket || !doc.storage_path) return null;

  const { data: signed, error: signError } = await supabase.storage
    .from(doc.storage_bucket)
    .createSignedUrl(doc.storage_path, 120);
  if (signError || !signed?.signedUrl) return null;
  return signed.signedUrl;
}

async function ensureReceiptDocument(paymentId: string): Promise<string | null> {
  const existing = await signedReceiptUrl(paymentId);
  if (existing) return existing;

  // Best-effort — Edge may 403 under student JWT depending on RLS; ignore and fall back.
  try {
    await supabase.functions.invoke("generate-receipt", {
      body: { payment_id: paymentId },
    });
  } catch {
    /* ignore */
  }
  return signedReceiptUrl(paymentId);
}

function buildLocalReceiptText(params: {
  invoiceNumber: string;
  totalPaise: number;
  payments: PaymentRow[];
  studentName?: string | null;
}): string {
  const lines = [
    "HOSTYLIA — PAYMENT RECEIPT",
    "===========================",
    `Invoice: ${params.invoiceNumber}`,
    params.studentName ? `Student: ${params.studentName}` : null,
    `Invoice total: ${formatInr(params.totalPaise)}`,
    "",
    "Payments:",
    ...params.payments.map(
      (p) =>
        `- ${p.payment_number ?? p.id.slice(0, 8)} · ${formatInr(p.amount_paise)} · ${
          p.paid_at ? formatDate(p.paid_at) : "—"
        } · ${p.mode ?? "ONLINE"}`,
    ),
    "",
    `Generated: ${new Date().toISOString()}`,
  ];
  return lines.filter(Boolean).join("\n");
}

/** Opens signed receipt URL, or shares a local text receipt fallback. */
export async function downloadInvoiceReceipt(params: {
  invoiceId: string;
  invoiceNumber: string;
  totalPaise: number;
  studentName?: string | null;
}): Promise<"opened" | "shared"> {
  const payments = await paymentsForInvoice(params.invoiceId);
  if (payments.length === 0) {
    throw new Error("No captured payment found for this invoice.");
  }

  for (const payment of payments) {
    const url = await ensureReceiptDocument(payment.id);
    if (url) {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        return "opened";
      }
    }
  }

  const text = buildLocalReceiptText({
    invoiceNumber: params.invoiceNumber,
    totalPaise: params.totalPaise,
    payments,
    studentName: params.studentName,
  });
  const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!dir) throw new Error("File system unavailable on this device.");
  const path = `${dir}hostylia-receipt-${params.invoiceNumber.replace(/[^\w.-]+/g, "_")}.txt`;
  await FileSystem.writeAsStringAsync(path, text, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(path, {
      mimeType: "text/plain",
      dialogTitle: `Receipt ${params.invoiceNumber}`,
      UTI: "public.plain-text",
    });
    return "shared";
  }

  throw new Error("Sharing is not available on this device.");
}

export function buildRazorpayCheckoutHtml(options: {
  key: string;
  amount: number;
  currency: string;
  orderId: string;
  name: string;
  description: string;
  prefill?: CheckoutPrefill;
  themeColor: string;
}): string {
  const prefill = options.prefill ?? {};
  const payload = {
    key: options.key,
    amount: options.amount,
    currency: options.currency,
    order_id: options.orderId,
    name: options.name,
    description: options.description,
    prefill: {
      name: prefill.name ?? "",
      email: prefill.email ?? "",
      contact: prefill.contact ?? "",
    },
    theme: { color: options.themeColor },
  };
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <style>html,body{margin:0;background:#070b18;color:#e9eef7;font-family:system-ui}</style>
</head>
<body>
  <p style="padding:16px;font-size:14px">Opening Razorpay…</p>
  <script>
    (function () {
      var options = ${json};
      options.handler = function (response) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: "success", response: response }));
      };
      options.modal = {
        ondismiss: function () {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: "dismiss" }));
        }
      };
      var rzp = new Razorpay(options);
      rzp.on("payment.failed", function (resp) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: "failed", response: resp }));
      });
      rzp.open();
    })();
  </script>
</body>
</html>`;
}
