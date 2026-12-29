/**
 * Liquid Glass screen frames:
 * - `GlassScreen`: a screen whose native header is hidden. The ambient
 *   ground, a transparent `Screen` (floating tab bar padding included) and
 *   the in-content `header`, revealed first: `StudentTabHeader` on a tab
 *   root, `GlassScreenHeader` on a pushed screen. The route's Stack screen
 *   must set `headerShown: false`; the header handles the top safe area.
 *   Sheets go beside it, in a fragment.
 * - `AmbientGround`: just the ambient ground, behind a screen whose header
 *   comes from its Stack (`useGlassPushedScreenOptions`). The ground starts at
 *   the top of the screen, under that header, so there is no seam. Shared
 *   primitives inside it draw themselves in the glass look (`useOnGlass`).
 */
import { HeaderHeightContext } from "expo-router/react-navigation";
import { useContext, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { cx } from "@/design/cx";
import { AmbientBackground } from "@/design/LiquidGlass";
import { Reveal } from "@/design/Reveal";
import { Screen, type ScreenProps } from "@/design/Screen";
import { GlassGroundContext } from "@/theme/glass-ground";

/**
 * Off (`isOn={false}`), children render as they are (views shared with the
 * classic Parent screens).
 */
export function AmbientGround({ isOn = true, children }: { isOn?: boolean; children: ReactNode }) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  if (!isOn) return children;
  return (
    <GlassGroundContext.Provider value>
      <View style={styles.fill}>
        <View pointerEvents="none" style={[styles.ground, { top: -headerHeight }]}>
          <AmbientBackground />
        </View>
        {children}
      </View>
    </GlassGroundContext.Provider>
  );
}

export type GlassScreenProps = Omit<ScreenProps, "className"> & {
  /** The in-content header, rendered as the first child. */
  header: ReactNode;
};

export function GlassScreen({ header, children, contentClassName, ...screen }: GlassScreenProps) {
  return (
    <AmbientGround>
      <Screen {...screen} contentClassName={cx("pt-0", contentClassName)}>
        <Reveal index={0}>{header}</Reveal>
        {children}
      </Screen>
    </AmbientGround>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  ground: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
