/**
 * Banner: an inline, in-flow message on a soft tone surface (tone fill +
 * hairline + tone icon + text), e.g. "KYC required", a form error, a
 * neutral "check your inbox" notice. Always icon + colour.
 *
 * - `tone="danger"` / `"warning"` banners are announced (`role="alert"`) so
 *   a screen reader hears a new error without moving focus.
 * - Optional `action` renders a compact text button (44pt target) under the
 *   text; optional `onPress` makes the whole banner a button instead, with a
 *   visible affordance (trailing chevron in the tone colour) and the same
 *   press feedback as `Card` (subtle scale + iOS highlight / Android ripple).
 *   A pressable danger / warning banner keeps its live region, and on iOS
 *   (no live regions) it is announced once when it appears.
 *
 * Banners are content, not chrome: never glass. For transient feedback after
 * an action use `useNotify()` (toast) instead.
 */
import { PressableFeedback } from "heroui-native";
import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { AccessibilityInfo, Platform, Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type BannerProps = {
  tone: StatusTone;
  /** Already-translated. Optional when `description` says it all. */
  title?: string;
  description?: string;
  /** Overrides the tone's default icon. */
  icon?: LucideIcon;
  action?: { label: string; onPress: () => void; accessibilityHint?: string };
  onPress?: () => void;
  accessibilityHint?: string;
  className?: string;
  testID?: string;
};

export function Banner({
  tone,
  title,
  description,
  icon,
  action,
  onPress,
  accessibilityHint,
  className,
  testID,
}: BannerProps) {
  const spec = toneSpecs[tone];
  const colors = useToneColors(tone);
  const Icon = icon ?? spec.icon;
  const isAlert = tone === "danger" || tone === "warning";
  const label = [title, description].filter(Boolean).join(". ");
  const isPressable = !!onPress;

  // iOS has no live regions: announce a pressable alert once when it appears
  // (the static branch uses role="alert", which VoiceOver already reads).
  useEffect(() => {
    if (Platform.OS === "ios" && isPressable && isAlert && label) {
      AccessibilityInfo.announceForAccessibility(label);
    }
  }, [isAlert, isPressable, label]);

  const body = (
    <View className="flex-row items-start gap-3">
      <View className="pt-0.5" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon size={20} color={colors.fg} strokeWidth={2.1} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        {title ? (
          <Text variant="subhead" className={cx("font-semibold", spec.className.text)}>
            {title}
          </Text>
        ) : null}
        {description ? (
          <Text variant="footnote" className="text-foreground">
            {description}
          </Text>
        ) : null}
        {action ? (
          <Pressable
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityHint={action.accessibilityHint}
            hitSlop={6}
            className="mt-1 self-start justify-center active:opacity-60"
            style={{ minHeight: 44 }}
          >
            <Text variant="subhead" className={cx("font-semibold", spec.className.text)}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {isPressable ? (
        <View className="self-center" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ChevronRight size={18} color={colors.fg} strokeWidth={2.2} />
        </View>
      ) : null}
    </View>
  );

  const classes = cx(
    "rounded-2xl border px-4 py-3",
    spec.className.bg,
    spec.className.border,
    className,
  );

  if (onPress) {
    return (
      <PressableFeedback
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityLiveRegion={isAlert ? "polite" : "none"}
        animation={{ scale: { value: 0.985 } }}
        className={cx("overflow-hidden", classes)}
        style={{ borderCurve: "continuous" }}
        testID={testID}
      >
        {Platform.OS === "android" ? <PressableFeedback.Ripple /> : <PressableFeedback.Highlight />}
        {body}
      </PressableFeedback>
    );
  }

  return (
    <View
      className={classes}
      style={{ borderCurve: "continuous" }}
      accessibilityRole={isAlert ? "alert" : undefined}
      accessibilityLiveRegion={isAlert ? "polite" : "none"}
      testID={testID}
    >
      {body}
    </View>
  );
}
