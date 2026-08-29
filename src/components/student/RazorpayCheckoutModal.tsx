/**
 * Razorpay Standard Checkout inside a WebView — works in Expo Go without
 * react-native-razorpay native modules. Success still depends on webhook.
 */
import { Button, Typography } from "heroui-native";
import { Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import {
  buildRazorpayCheckoutHtml,
  type CheckoutPrefill,
  type RazorpayOrder,
} from "@/lib/student-payments";

type CheckoutMessage =
  | { type: "success"; response: Record<string, unknown> }
  | { type: "failed"; response: Record<string, unknown> }
  | { type: "dismiss" };

export function RazorpayCheckoutModal({
  order,
  visible,
  prefill,
  themeColor,
  description,
  onClose,
  onCheckoutClosed,
}: {
  order: RazorpayOrder | null;
  visible: boolean;
  prefill?: CheckoutPrefill;
  themeColor: string;
  description: string;
  onClose: () => void;
  /** Fired after user completes or dismisses checkout (not proof of capture). */
  onCheckoutClosed: (result: "success" | "failed" | "dismiss") => void;
}) {
  const insets = useSafeAreaInsets();
  if (!order) return null;

  const html = buildRazorpayCheckoutHtml({
    key: order.key_id,
    amount: order.amount_paise,
    currency: order.currency || "INR",
    orderId: order.order_id,
    name: "Hostylia",
    description,
    prefill,
    themeColor,
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
          <Typography type="body-sm" weight="semibold">
            Pay with Razorpay
          </Typography>
          <Button size="sm" variant="ghost" onPress={onClose}>
            Close
          </Button>
        </View>
        <WebView
          originWhitelist={["*"]}
          source={{ html, baseUrl: "https://checkout.razorpay.com" }}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          onMessage={(event) => {
            try {
              const raw = JSON.parse(event.nativeEvent.data) as CheckoutMessage;
              if (raw.type === "success") onCheckoutClosed("success");
              else if (raw.type === "failed") onCheckoutClosed("failed");
              else onCheckoutClosed("dismiss");
            } catch {
              onCheckoutClosed("dismiss");
            }
          }}
        />
      </View>
    </Modal>
  );
}
