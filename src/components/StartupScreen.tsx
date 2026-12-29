/**
 * Branded startup screen (the React view that takes over from the native
 * splash while auth + workspace load).
 *
 * An airy ground (light) / deep navy (dark), the Hostylia lockup, "Getting
 * things ready…" and translucent glass "buildings" at the bottom edges.
 * Static: it is removed as soon as the first screen is ready.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { BrandLockup } from "@/design/BrandLockup";
import { GlassCityBackdrop } from "@/design/glass/GlassCityBackdrop";
import { hideNativeSplash, useStartupReady } from "@/lib/splash";
import { useThemedBrandLogo } from "@/theme/brand-logo";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Long enough not to flash when the app is ready at once. */
const MIN_VISIBLE_MS = 250;
const MAX_VISIBLE_MS = 6000;

export function StartupScreen() {
  const { t } = useTranslation();
  const ready = useStartupReady();
  const c = useGlassUi();
  const { aspect } = useThemedBrandLogo();

  const [laidOut, setLaidOut] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [finished, setFinished] = useState(false);

  const done = timedOut || (minimumElapsed && ready);

  useEffect(() => {
    if (!laidOut) return;
    const minimum = setTimeout(() => setMinimumElapsed(true), MIN_VISIBLE_MS);
    const maximum = setTimeout(() => setTimedOut(true), MAX_VISIBLE_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(maximum);
    };
  }, [laidOut]);

  // Latched: once gone it never comes back.
  useEffect(() => {
    if (done) setFinished(true);
  }, [done]);

  if (finished) return null;

  return (
    <View
      style={[styles.screen, { backgroundColor: c.startupGround }]}
      onLayout={() => {
        hideNativeSplash();
        setLaidOut(true);
      }}
      accessibilityViewIsModal
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.gettingReady")}
    >
      <GlassCityBackdrop />

      <View style={styles.center}>
        <View style={[styles.logo, { aspectRatio: aspect }]}>
          <BrandLockup isFill isDecorative />
        </View>
        <Text style={[styles.caption, { color: c.startupInk }]} maxFontSizeMultiplier={1.4}>
          {t("common.gettingReady")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: "18%",
  },
  logo: {
    width: "77%",
    maxWidth: 360,
  },
  caption: {
    marginTop: 40,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
});
