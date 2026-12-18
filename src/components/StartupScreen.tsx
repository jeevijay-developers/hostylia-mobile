/**
 * Branded startup screen (the React view that takes over from the native
 * splash while auth + workspace load).
 *
 * Liquid Glass redesign: an airy ground (light) / deep navy (dark), the
 * Hostylia lockup, a blue → cyan progress bar with "Getting things ready…"
 * and translucent glass "buildings" rising from the bottom edges.
 *
 * Startup has no real progress to report, so the bar eases towards ~85%
 * while we wait and fills to 100% once the app is ready, then fades out.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { BrandLockup } from "@/design/BrandLockup";
import { GlassCityBackdrop } from "@/design/glass/GlassCityBackdrop";
import { hideNativeSplash, useStartupReady } from "@/lib/splash";
import { useThemedBrandLogo } from "@/theme/brand-logo";
import { useGlassUi } from "@/theme/use-theme-colors";

const MIN_VISIBLE_MS = 900;
const MAX_VISIBLE_MS = 6000;

export function StartupScreen() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const ready = useStartupReady();
  const c = useGlassUi();
  const { aspect } = useThemedBrandLogo();

  const [laidOut, setLaidOut] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [finished, setFinished] = useState(false);
  const [entrance] = useState(() => new Animated.Value(0));
  const [progress] = useState(() => new Animated.Value(0.08));
  const [fade] = useState(() => new Animated.Value(1));

  const done = timedOut || (minimumElapsed && ready);

  // Logo entrance + the "waiting" part of the bar.
  useEffect(() => {
    if (!laidOut) return;
    if (reduceMotion) {
      entrance.setValue(1);
      progress.setValue(0.5);
      return;
    }
    const anim = Animated.parallel([
      Animated.timing(entrance, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 0.52,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0.85,
          duration: 4200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]);
    anim.start();
    return () => anim.stop();
  }, [entrance, laidOut, progress, reduceMotion]);

  useEffect(() => {
    if (!laidOut) return;
    const minimum = setTimeout(() => setMinimumElapsed(true), MIN_VISIBLE_MS);
    const maximum = setTimeout(() => setTimedOut(true), MAX_VISIBLE_MS);
    return () => {
      clearTimeout(minimum);
      clearTimeout(maximum);
    };
  }, [laidOut]);

  // Ready: fill the bar, then fade the whole screen out.
  useEffect(() => {
    if (!done) return;
    if (reduceMotion) {
      setFinished(true);
      return;
    }
    progress.stopAnimation();
    const anim = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    anim.start(() => setFinished(true));
    return () => anim.stop();
  }, [done, fade, progress, reduceMotion]);

  if (finished) return null;

  return (
    <Animated.View
      style={[styles.screen, { backgroundColor: c.startupGround, opacity: fade }]}
      pointerEvents={done ? "none" : "auto"}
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
        <Animated.View
          style={[
            styles.logo,
            { aspectRatio: aspect },
            {
              opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              transform: [
                { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
                { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
              ],
            },
          ]}
        >
          <BrandLockup isFill isDecorative />
        </Animated.View>

        <View style={[styles.track, { backgroundColor: c.startupTrack }]}>
          <Animated.View style={[styles.fill, { transform: [{ scaleX: progress }] }]}>
            <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 8">
              <Defs>
                <LinearGradient id="startupBar" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={c.startupBarFrom} />
                  <Stop offset="1" stopColor={c.startupBarTo} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="8" fill="url(#startupBar)" />
            </Svg>
          </Animated.View>
        </View>

        <Text style={[styles.caption, { color: c.startupInk }]} maxFontSizeMultiplier={1.4}>
          {t("common.gettingReady")}
        </Text>
      </View>
    </Animated.View>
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
  track: {
    marginTop: 62,
    width: "47%",
    maxWidth: 220,
    height: 8,
    borderRadius: 999,
    overflow: "hidden",
  },
  fill: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
    transformOrigin: "left",
  },
  caption: {
    marginTop: 22,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.2,
  },
});
