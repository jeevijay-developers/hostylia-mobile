/**
 * Liquid Glass screen frames:
 * - `GlassScreen`: a screen whose native header is hidden. The ambient
 *   ground, a transparent `Screen` (floating tab bar padding included) and
 *   the in-content `header`, revealed first: `StudentTabHeader` on a tab
 *   root, `GlassScreenHeader` on a pushed screen. The route's Stack screen
 *   must set `headerShown: false`; the header handles the top safe area.
 *   Sheets go beside it, in a fragment.
 * - `AmbientGround`: just the ambient ground, behind a screen that keeps
 *   its native header (its scroll view must be transparent).
 */
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { cx } from "@/design/cx";
import { AmbientBackground } from "@/design/LiquidGlass";
import { Reveal } from "@/design/Reveal";
import { Screen, type ScreenProps } from "@/design/Screen";

/**
 * Off (`isOn={false}`), children render as they are (views shared with the
 * classic Parent screens).
 */
export function AmbientGround({ isOn = true, children }: { isOn?: boolean; children: ReactNode }) {
  if (!isOn) return children;
  return (
    <View style={styles.fill}>
      <AmbientBackground />
      {children}
    </View>
  );
}

export type GlassScreenProps = Omit<ScreenProps, "className"> & {
  /** The in-content header, rendered as the first child. */
  header: ReactNode;
};

export function GlassScreen({ header, children, contentClassName, ...screen }: GlassScreenProps) {
  return (
    <AmbientGround>
      <Screen {...screen} className="bg-transparent" contentClassName={cx("pt-0", contentClassName)}>
        <Reveal index={0}>{header}</Reveal>
        {children}
      </Screen>
    </AmbientGround>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
