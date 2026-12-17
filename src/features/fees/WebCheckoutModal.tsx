/**
 * Easebuzz hosted payment page in a WebView (the app's only checkout).
 *
 * - UPI intent: the page navigates to `upi://…`, an app scheme (`tez://`,
 *   `phonepe://`, `paytmmp://`) or an Android `intent://…#Intent;scheme=upi;…`
 *   URL; those are handed to the OS instead of loading in the WebView.
 * - When Easebuzz is done it posts to the web app's `/api/easebuzz/return`,
 *   which redirects to `…/api/easebuzz/return?to=app&result=…`. That URL is
 *   intercepted here and closes the modal. The result only says how checkout
 *   ended. It is NOT proof of payment: the screen then waits for the webhook
 *   (`usePaymentConfirmation`).
 */
import { X } from "lucide-react-native";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { IconButton, Text } from "@/design";

import type { CheckoutOutcome, PaymentOrder } from "./checkout";

export type CheckoutPrefill = { name?: string; email?: string; contact?: string };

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

/** `…/api/easebuzz/return?to=app&result=…` → outcome; null for any other URL. */
function returnOutcome(url: string): CheckoutOutcome | null {
  if (!/^https:\/\/[^/]+\/api\/easebuzz\/return\?/i.test(url)) return null;
  let result: string | null = null;
  try {
    result = new URL(url).searchParams.get("result");
  } catch {
    result = null;
  }
  // The POST from Easebuzz itself (no result yet) is left to load; its redirect carries the result.
  if (!result) return null;
  if (result === "success" || result === "pending") return { kind: "submitted" };
  if (result === "cancelled") return { kind: "cancelled" };
  return { kind: "failed", message: null };
}

export function WebCheckoutModal({
  order,
  onFinish,
}: {
  order: PaymentOrder | null;
  /** Checkout closed (not proof of payment). */
  onFinish: (outcome: CheckoutOutcome) => void;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  // One outcome per checkout: the return URL can be seen by both the load guard and the
  // navigation listener (Android does not always ask before following a redirect).
  const finishedFor = useRef<string | null>(null);
  if (!order) return null;

  const finish = (outcome: CheckoutOutcome) => {
    if (finishedFor.current === order.txnid) return;
    finishedFor.current = order.txnid;
    onFinish(outcome);
  };

  const shouldLoad = (url: string): boolean => {
    const outcome = returnOutcome(url);
    if (outcome) {
      finish(outcome);
      return false;
    }
    return shouldLoadInWebView(url);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => finish({ kind: "cancelled" })}>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center justify-between border-b border-border py-1 pl-4 pr-2">
          <Text variant="headline" className="flex-1" accessibilityRole="header">
            {t("student.checkoutTitle")}
          </Text>
          <IconButton icon={X} accessibilityLabel={t("common.close")} onPress={() => finish({ kind: "cancelled" })} />
        </View>
        <WebView
          source={{ uri: order.pay_url }}
          originWhitelist={["https://*", "upi://*", "intent://*", "tez://*", "phonepe://*", "paytmmp://*", "bhim://*"]}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(req) => shouldLoad(req.url)}
          onNavigationStateChange={(nav) => {
            const outcome = returnOutcome(nav.url);
            if (outcome) finish(outcome);
          }}
        />
      </View>
    </Modal>
  );
}
