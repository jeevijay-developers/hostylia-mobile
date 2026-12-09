/**
 * ContactActions: the row of labelled round actions under a contact (iOS
 * Contacts card "message · call · mail", M3 tonal icon buttons). Each action
 * is a tonal squircle with its icon and a short label underneath; all
 * actions share the row width equally.
 *
 * - Solid tonal fills (never glass): the tone says what the action does
 *   (call = success, message = brand, …) and the label always says it in
 *   words, so colour is never the only signal.
 * - Every action is a 44pt+ button with an impact haptic, a spoken label
 *   (defaults to the visible one) and an optional hint.
 * - Labels wrap to two lines (long labels, large text) instead of truncating.
 * - Disabled actions stay visible but dimmed, so the layout never jumps.
 */
import type { LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";

import { MIN_TOUCH_TARGET } from "@/design/accessibility";
import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type ContactAction = {
  key: string;
  /** Already-translated, one or two words ("Call", "WhatsApp"). */
  label: string;
  icon: LucideIcon;
  tone?: StatusTone;
  onPress: () => void;
  /** Spoken label when the visible one is too short ("Call the hostel office"). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  isDisabled?: boolean;
};

export type ContactActionsProps = {
  actions: readonly ContactAction[];
  /** Spoken group label (e.g. "Contact the hostel office"). */
  accessibilityLabel?: string;
  className?: string;
};

function ActionButton({ action }: { action: ContactAction }) {
  const tone = action.tone ?? "brand";
  const colors = useToneColors(tone);
  const Icon = action.icon;
  return (
    <Pressable
      onPress={() => {
        haptics.impact();
        action.onPress();
      }}
      disabled={action.isDisabled}
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityHint={action.accessibilityHint}
      accessibilityState={{ disabled: action.isDisabled ?? false }}
      className={cx("min-w-0 flex-1 items-center gap-1.5 active:opacity-70", action.isDisabled ? "opacity-40" : undefined)}
      style={{ minHeight: MIN_TOUCH_TARGET }}
    >
      <View
        className={cx("w-full items-center justify-center rounded-2xl border", toneSpecs[tone].className.bg, toneSpecs[tone].className.border)}
        style={{ height: 52, borderCurve: "continuous" }}
      >
        <Icon size={22} color={colors.fg} strokeWidth={2} />
      </View>
      <Text variant="caption1" className={cx("text-center font-semibold", toneSpecs[tone].className.text)} numberOfLines={2}>
        {action.label}
      </Text>
    </Pressable>
  );
}

export function ContactActions({ actions, accessibilityLabel, className }: ContactActionsProps) {
  if (actions.length === 0) return null;
  return (
    <View className={cx("flex-row gap-2", className)} accessibilityLabel={accessibilityLabel}>
      {actions.map((action) => (
        <ActionButton key={action.key} action={action} />
      ))}
    </View>
  );
}
