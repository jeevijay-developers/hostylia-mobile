/**
 * Reveal: a plain wrapper for the top-level sections of a screen. The app has
 * no motion (owner decision 2026-12-29, docs/RULES.md §6), so sections appear
 * in place. It only keeps the shared wrapper API (`index`, `style`).
 */
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export function Reveal({
  children,
  style,
}: {
  /** Section order on the screen. Has no visual effect. */
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={style}>{children}</View>;
}
