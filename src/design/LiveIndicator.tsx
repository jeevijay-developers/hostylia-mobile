/**
 * LiveIndicator: a small "Live" marker for data kept current by realtime
 * (a static tone dot plus its text label, so it is never colour alone).
 * `isPaused` shows a neutral dot (e.g. while the data is refetching after an
 * error).
 */
import { View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type LiveIndicatorProps = {
  /** Already-translated label, e.g. "Live". */
  label: string;
  tone?: StatusTone;
  isPaused?: boolean;
  className?: string;
};

const DOT = 8;

export function LiveIndicator({ label, tone = "success", isPaused = false, className }: LiveIndicatorProps) {
  const activeTone: StatusTone = isPaused ? "neutral" : tone;
  const colors = useToneColors(activeTone);

  return (
    <View
      className={cx(
        "flex-row items-center gap-1.5 self-start rounded-full border px-2 py-0.5",
        toneSpecs[activeTone].className.bg,
        toneSpecs[activeTone].className.border,
        className,
      )}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.fg }} />
      <Text variant="caption2" className={cx("font-semibold uppercase tracking-wide", toneSpecs[activeTone].className.text)}>
        {label}
      </Text>
    </View>
  );
}
