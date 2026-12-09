/**
 * LiveIndicator: a small "Live" marker for data kept current by realtime
 * (a pulsing tone dot plus its text label, so it is never colour alone).
 *
 * The pulse is a soft halo (Reanimated, UI thread); with Reduce Motion on
 * the dot is static. `isPaused` shows a neutral, static dot (e.g. while the
 * data is refetching after an error).
 */
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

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
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || isPaused) {
      cancelAnimation(pulse);
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
    return () => cancelAnimation(pulse);
  }, [isPaused, pulse, reduceMotion]);

  const halo = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 1.6 }],
  }));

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
      <View style={{ width: DOT, height: DOT }} className="items-center justify-center">
        <Animated.View
          style={[
            { position: "absolute", width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.fg },
            halo,
          ]}
        />
        <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.fg }} />
      </View>
      <Text variant="caption2" className={cx("font-semibold uppercase tracking-wide", toneSpecs[activeTone].className.text)}>
        {label}
      </Text>
    </View>
  );
}
