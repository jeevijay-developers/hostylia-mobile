/**
 * Razorpay Standard Checkout in a WebView: the V17 fallback for builds
 * without the native SDK (Expo Go, an old dev client). Moved from
 * src/components/student/RazorpayCheckoutModal.tsx and student-payments.ts.
 *
 * - UPI intent: Checkout navigates to `upi://…`, an app scheme (`tez://`,
 *   `phonepe://`, `paytmmp://`) or an Android `intent://…#Intent;scheme=upi;…`
 *   URL; those are handed to the OS instead of loading in the WebView.
 * - The page's callbacks only say how Checkout closed. They are NOT proof of
 *   payment: the screen then waits for the webhook (`usePaymentConfirmation`).
 */
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Linking, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { IconButton, Text } from "@/design";
import { useThemeColors } from "@/theme/use-theme-colors";

import type { CheckoutOutcome, RazorpayOrder } from "./checkout";

export type CheckoutPrefill = { name?: string; email?: string; contact?: string };

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildCheckoutHtml(options: {
  order: RazorpayOrder;
  description: string;
  prefill?: CheckoutPrefill;
  themeColor: string;
  background: string;
  foreground: string;
  loadingLabel: string;
}): string {
  const cssColor = (value: string) => value.replace(/[^#0-9a-zA-Z]/g, "");
  const payload = {
    key: options.order.key_id,
    amount: options.order.amount_paise,
    currency: options.order.currency || "INR",
    order_id: options.order.order_id,
    name: "Hostylia",
    description: options.description,
    prefill: {
      name: options.prefill?.name ?? "",
      email: options.prefill?.email ?? "",
      contact: options.prefill?.contact ?? "",
    },
    theme: { color: options.themeColor },
  };
  const json = JSON.stringify(payload).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <style>html,body{margin:0;background:${cssColor(options.background)};color:${cssColor(options.foreground)};font-family:system-ui}</style>
</head>
<body>
  <p style="padding:16px;font-size:14px">${escapeHtml(options.loadingLabel)}</p>
  <script>
    (function () {
      var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
      var options = ${json};
      options.handler = function () { post({ type: "success" }); };
      options.modal = { ondismiss: function () { post({ type: "dismiss" }); } };
      var rzp = new Razorpay(options);
      rzp.on("payment.failed", function (resp) {
        var d = resp && resp.error && resp.error.description;
        post({ type: "failed", message: typeof d === "string" ? d : null });
      });
      rzp.open();
    })();
  </script>
</body>
</html>`;
}

/** `intent://pay?…#Intent;scheme=upi;package=…;end` → `upi://pay?…`. */
function intentToUrl(url: string): string | null {
  const hash = url.indexOf("#Intent;");
  if (hash < 0) return null;
  const scheme = /;scheme=([^;]+);/.exec(url.slice(hash))?.[1];
  if (!scheme) return null;
  return `${scheme}://${url.slice("intent://".length, hash)}`;
}

/** Hands UPI / app-scheme navigations to the OS. Returns false when handled. */
function shouldLoadInWebView(url: string): boolean {
  if (/^(https?|about|data|blob):/i.test(url)) return true;
  const target = url.startsWith("intent://") ? intentToUrl(url) : url;
  if (target) {
    void Linking.openURL(target).catch(() => {
      // No UPI app for this scheme: Checkout shows its own "app not found" state.
    });
  }
  return false;
}

function parseMessage(raw: string): CheckoutOutcome {
  try {
    const msg: unknown = JSON.parse(raw);
    const type = typeof msg === "object" && msg !== null ? Reflect.get(msg, "type") : null;
    if (type === "success") return { kind: "submitted" };
    if (type === "failed") {
      const message: unknown = typeof msg === "object" && msg !== null ? Reflect.get(msg, "message") : null;
      return { kind: "failed", message: typeof message === "string" ? message : null };
    }
  } catch {
    // fall through
  }
  return { kind: "cancelled" };
}

export function WebCheckoutModal({
  order,
  description,
  prefill,
  onFinish,
}: {
  order: RazorpayOrder | null;
  description: string;
  prefill?: CheckoutPrefill;
  /** Checkout closed (not proof of payment). */
  onFinish: (outcome: CheckoutOutcome) => void;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (!order) return null;

  const html = buildCheckoutHtml({
    order,
    description,
    prefill,
    themeColor: colors.primary,
    background: colors.background,
    foreground: colors.foreground,
    loadingLabel: t("student.checkoutOpening"),
  });

  return (
    <Modal visible animationType="slide" onRequestClose={() => onFinish({ kind: "cancelled" })}>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center justify-between border-b border-border py-1 pl-4 pr-2">
          <Text variant="headline" className="flex-1" accessibilityRole="header">
            {t("student.checkoutTitle")}
          </Text>
          <IconButton icon={X} accessibilityLabel={t("common.close")} onPress={() => onFinish({ kind: "cancelled" })} />
        </View>
        <WebView
          originWhitelist={["*"]}
          source={{ html, baseUrl: "https://checkout.razorpay.com" }}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(req) => shouldLoadInWebView(req.url)}
          onMessage={(event) => onFinish(parseMessage(event.nativeEvent.data))}
        />
      </View>
    </Modal>
  );
}
