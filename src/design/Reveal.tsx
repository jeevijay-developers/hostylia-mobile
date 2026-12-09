/**
 * Motion presets (Reanimated layout animations), so every screen moves the
 * same way:
 *
 * - `<Reveal index={n}>`: a section fades and rises into place when it
 *   first mounts, staggered by `index` (40ms apart, capped), the iOS-style
 *   "content settles in" entrance. Use on the top-level sections of a
 *   screen, not on every list row.
 * - `layoutTransition`: a soft spring for siblings that move when content
 *   above them appears/disappears (pass as `layout`).
 *
 * Both follow the OS "Reduce Motion" setting (`ReduceMotion.System`): with
 * it on, content appears without movement.
 *
 * The animated wrapper takes `style` only (Uniwind class names go on the
 * plain child Views), so it is safe for every Reanimated version.
 */
import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";

const STAGGER_MS = 40;
const MAX_STAGGER = 8;

export const layoutTransition = LinearTransition.springify()
  .damping(22)
  .stiffness(220)
  .reduceMotion(ReduceMotion.System);

export function enterFromBelow(index = 0) {
  return FadeInDown.duration(340)
    .delay(Math.min(index, MAX_STAGGER) * STAGGER_MS)
    .reduceMotion(ReduceMotion.System);
}

export const fadeIn = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
/** Quick fade for content that collapses (an accordion closing). */
export const fadeOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);

export function Reveal({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Animated.View entering={enterFromBelow(index)} layout={layoutTransition} style={style}>
      {children}
    </Animated.View>
  );
}
