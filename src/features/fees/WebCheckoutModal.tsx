/**
 * Easebuzz hosted payment page in a WebView (the app's only checkout).
 *
 * - UPI intent: the page navigates to `upi://…`, an app scheme (`tez://`,
 *   `phonepe://`, `paytmmp://`) or an Android `intent:…#Intent;scheme=upi;…`
 *   URL; the known ones are handed to the OS, any other scheme is dropped.
 * - When Easebuzz is done it posts to the web app's `/api/easebuzz/return`,
 *   which redirects to `…/api/easebuzz/return?to=app&result=…`. That URL is
 *   intercepted here and closes the modal. The result only says how checkout
 *   ended. It is NOT proof of payment: the screen then waits for the webhook
 *   (`usePaymentConfirmation`).
 * - Everything else that ends the page (the payer leaves, the page process
 *   dies, the return page does not load) is `closed`: a UPI app may still
 *   complete the payment, so it is never reported as cancelled.
 */
import { CircleAlert, WifiOff, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Modal, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { Banner, Button, Card, IconButton, Text } from "@/design";

import type { CheckoutOutcome, PaymentOrder } from "./checkout";

export type CheckoutPrefill = { name?: string; email?: string; contact?: string };

/** Schemes the payment page may open outside the app: UPI apps, phone and mail. */
const EXTERNAL_SCHEMES = new Set([
  "upi",
  "gpay",
  "tez",
  "phonepe",
  "paytmmp",
  "paytm",
  "bhim",
  "credpay",
  "amazonpay",
  "mobikwik",
  "tel",
  "mailto",
]);

/** The return page is ours: any other host ending in the same path is just a page. */
const RETURN_URL = /^https:\/\/(www\.)?hostylia\.com\/api\/easebuzz\/return(?=[/?#]|$)/i;

function schemeOf(url: string): string {
  return /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase() ?? "";
}

/**
 * `intent://pay?…#Intent;scheme=upi;package=…;S.browser_fallback_url=…;end` →
 * `upi://pay?…` plus the page to show when no app can open it.
 */
function parseIntentUrl(url: string): { target: string | null; fallback: string | null } {
  const hash = url.indexOf("#Intent;");
  if (hash < 0) return { target: null, fallback: null };
  const extras = url.slice(hash);
  const scheme = /;scheme=([^;]+);/.exec(extras)?.[1];
  const path = url.slice(0, hash).replace(/^intent:(\/\/)?/i, "");
  let fallback: string | null = null;
  try {
    fallback = decodeURIComponent(/;S\.browser_fallback_url=([^;]+);/.exec(extras)?.[1] ?? "") || null;
  } catch {
    fallback = null;
  }
  return { target: scheme ? `${scheme}://${path}` : null, fallback };
}

/** An https page that keeps the payer in checkout. A store listing would replace the payment page with a dead end. */
function isUsableFallback(url: string | null): url is string {
  return !!url && /^https:\/\//i.test(url) && !/^https:\/\/play\.google\.com\//i.test(url);
}

/** `…/api/easebuzz/return?to=app&result=…` → outcome; null for any other URL. */
function returnOutcome(url: string): CheckoutOutcome | null {
  if (!RETURN_URL.test(url)) return null;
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
  /** Checkout ended (not proof of payment). */
  onFinish: (outcome: CheckoutOutcome) => void;
}) {
  // Keyed: every checkout starts with fresh state.
  return order ? <CheckoutPage key={order.txnid} order={order} onFinish={onFinish} /> : null;
}

function CheckoutPage({ order, onFinish }: { order: PaymentOrder; onFinish: (outcome: CheckoutOutcome) => void }) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const webView = useRef<WebView>(null);
  // One outcome per checkout: the return URL can be seen by both the load guard and the
  // navigation listener (Android does not always ask before following a redirect).
  const isFinished = useRef(false);
  /** Easebuzz has sent the payer to our return page: checkout itself is over. */
  const hasReachedReturn = useRef(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [hasNoApp, setHasNoApp] = useState(false);

  const finish = (outcome: CheckoutOutcome) => {
    if (isFinished.current) return;
    isFinished.current = true;
    onFinish(outcome);
  };

  const openOutside = (url: string) => {
    const { target, fallback } = schemeOf(url) === "intent" ? parseIntentUrl(url) : { target: url, fallback: null };
    const showFallback = () => {
      if (isUsableFallback(fallback)) {
        webView.current?.injectJavaScript(`window.location.assign(${JSON.stringify(fallback)});true;`);
      } else {
        setHasNoApp(true);
      }
    };
    if (!target || !EXTERNAL_SCHEMES.has(schemeOf(target))) {
      // An unknown scheme is dropped quietly unless the page itself asked for an app hand-off.
      if (schemeOf(url) === "intent") showFallback();
      return;
    }
    Linking.openURL(target).then(() => setHasNoApp(false), showFallback);
  };

  const shouldLoad = (url: string): boolean => {
    const outcome = returnOutcome(url);
    if (outcome) {
      finish(outcome);
      return false;
    }
    if (RETURN_URL.test(url)) hasReachedReturn.current = true;
    if (/^(https?|about|data|blob):/i.test(url)) return true;
    openOutside(url);
    return false;
  };

  /** Our return page did not load, so its result is lost: checkout is over, the outcome unknown. */
  const finishIfReturnFailed = (url: string) => {
    if (hasReachedReturn.current || RETURN_URL.test(url)) finish({ kind: "closed" });
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => setIsLeaving((open) => !open)}>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View
          className="flex-1"
          accessibilityElementsHidden={isLeaving}
          importantForAccessibility={isLeaving ? "no-hide-descendants" : "auto"}
        >
          <View className="flex-row items-center justify-between border-b border-border py-1 pl-4 pr-2">
            <Text variant="headline" className="flex-1" accessibilityRole="header">
              {t("student.checkoutTitle")}
            </Text>
            <IconButton icon={X} accessibilityLabel={t("common.close")} onPress={() => setIsLeaving(true)} />
          </View>
          {hasNoApp ? (
            <View className="px-4 py-2">
              <Banner tone="warning" icon={CircleAlert} description={t("fees.checkout.noUpiApp")} />
            </View>
          ) : null}
          <WebView
            ref={webView}
            source={{ uri: order.pay_url }}
            // Every URL must reach `shouldLoad`: outside the whitelist the library drops it (or opens it) itself.
            originWhitelist={["*"]}
            javaScriptEnabled
            domStorageEnabled
            startInLoadingState
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(req) => shouldLoad(req.url)}
            onNavigationStateChange={(nav) => {
              const outcome = returnOutcome(nav.url);
              if (outcome) finish(outcome);
              else if (RETURN_URL.test(nav.url)) hasReachedReturn.current = true;
            }}
            onError={(e) => finishIfReturnFailed(e.nativeEvent.url)}
            onHttpError={(e) => finishIfReturnFailed(e.nativeEvent.url)}
            // The page process was killed (low memory behind a UPI app): only a blank view is left.
            onRenderProcessGone={() => finish({ kind: "closed" })}
            onContentProcessDidTerminate={() => finish({ kind: "closed" })}
            renderError={() => (
              <View className="items-center justify-center gap-3 bg-background px-8" style={StyleSheet.absoluteFill}>
                <Banner
                  tone="warning"
                  icon={WifiOff}
                  title={t("fees.checkout.loadErrorTitle")}
                  description={t("fees.checkout.loadErrorBody")}
                />
                <Button
                  label={t("fees.checkout.tryAgain")}
                  isFullWidth
                  onPress={() => webView.current?.reload()}
                />
                <Button
                  label={t("fees.checkout.checkStatus")}
                  variant="outline"
                  isFullWidth
                  onPress={() => finish({ kind: "closed" })}
                />
              </View>
            )}
          />
        </View>
        {isLeaving ? (
          <View
            className="items-center justify-center bg-scrim px-6"
            style={StyleSheet.absoluteFill}
            accessibilityViewIsModal
          >
            <Card className="w-full gap-4 p-5">
              <View className="gap-1.5" accessibilityLiveRegion="polite">
                <Text variant="headline" accessibilityRole="header">
                  {t("fees.checkout.leaveTitle")}
                </Text>
                <Text variant="subhead" color="muted">
                  {t("fees.checkout.leaveBody")}
                </Text>
              </View>
              <View className="gap-2">
                <Button label={t("fees.checkout.stay")} isFullWidth onPress={() => setIsLeaving(false)} />
                <Button
                  label={t("fees.checkout.leave")}
                  variant="outline"
                  isFullWidth
                  onPress={() => finish({ kind: "closed" })}
                />
              </View>
            </Card>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
