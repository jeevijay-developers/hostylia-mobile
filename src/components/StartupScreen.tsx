/**
 * Branded startup screen (the React view that takes over from the native
 * splash while auth + workspace load).
 *
 * The animated Hostylia lockup (`LaunchLogo`) over an airy ground (light) /
 * deep navy (dark) with translucent glass "buildings" at the bottom edges. It
 * plays once per cold start, then fades out as soon as the first screen is
 * ready. "Getting things ready…" only shows when loading outlasts the logo.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { GlassCityBackdrop } from "@/design/glass/GlassCityBackdrop";
import { LAUNCH_LOGO_MS, LaunchLogo } from "@/design/launch/LaunchLogo";
import { hideNativeSplash, useStartupReady } from "@/lib/splash";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Lets the finished lockup register before the screen fades. */
const HOLD_MS = 150;
/** Reduce Motion: no sequence to wait for, just long enough not to flash. */
const REDUCED_VISIBLE_MS = 400;
const MAX_VISIBLE_MS = 6000;
const FADE_OUT_MS = 220;

export function StartupScreen() {
  const { t } = useTranslation();
  const ready = useStartupReady();
  const c = useGlassUi();
  const isReducedMotion = useReducedMotion();

  const [laidOut, setLaidOut] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  // Latched: once leaving or gone it never comes back.
  const [leaving, setLeaving] = useState(false);
  const [finished, setFinished] = useState(false);

  const clock = useSharedValue(isReducedMotion ? LAUNCH_LOGO_MS : 0);
  const backdrop = useSharedValue(isReducedMotion ? 1 : 0);
  const caption = useSharedValue(0);
  const screen = useSharedValue(1);

  const done = timedOut || (minimumElapsed && ready);

  useEffect(() => {
    if (!laidOut) return;
    const visibleMs = isReducedMotion ? REDUCED_VISIBLE_MS : LAUNCH_LOGO_MS + HOLD_MS;
    // The clock is linear; each part of the logo eases itself.
    clock.set(withTiming(LAUNCH_LOGO_MS, { duration: LAUNCH_LOGO_MS, easing: Easing.linear }));
    backdrop.set(withTiming(1, { duration: 600 }));
    caption.set(withDelay(visibleMs + 300, withTiming(1, { duration: 240 })));
    const minimum = setTimeout(() => setMinimumElapsed(true), visibleMs);
    const maximum = setTimeout(() => setTimedOut(true), MAX_VISIBLE_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(maximum);
    };
  }, [laidOut, isReducedMotion, clock, backdrop, caption]);

  useEffect(() => {
    if (done) setLeaving(true);
  }, [done]);

  useEffect(() => {
    if (!leaving) return;
    screen.set(withTiming(0, { duration: FADE_OUT_MS }));
    const timer = setTimeout(() => setFinished(true), FADE_OUT_MS);
    return () => clearTimeout(timer);
  }, [leaving, screen]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.get() }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.get() }));
  const captionStyle = useAnimatedStyle(() => ({ opacity: caption.get() }));

  if (finished) return null;

  return (
    <Animated.View
      style={[styles.screen, { backgroundColor: c.startupGround }, screenStyle]}
      onLayout={() => {
        hideNativeSplash();
        setLaidOut(true);
      }}
      pointerEvents={leaving ? "none" : "auto"}
      accessibilityViewIsModal={!leaving}
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.gettingReady")}
    >
      <Animated.View style={[styles.fill, backdropStyle]} pointerEvents="none">
        <GlassCityBackdrop />
      </Animated.View>

      <View style={styles.center}>
        <LaunchLogo clock={clock} />
      </View>

      <Animated.Text style={[styles.caption, { color: c.startupInk }, captionStyle]} maxFontSizeMultiplier={1.4}>
        {t("common.gettingReady")}
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
  },
  fill: { ...StyleSheet.absoluteFill },
  // Dead centre, like the native splash image it takes over from.
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  caption: {
    position: "absolute",
    top: "50%",
    left: 24,
    right: 24,
    marginTop: 100,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
  },
});
