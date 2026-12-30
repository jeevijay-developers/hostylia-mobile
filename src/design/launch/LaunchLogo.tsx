/**
 * LaunchLogo: the animated Hostylia lockup of the startup screen.
 *
 * It starts on the picture the native splash shows (the house alone, centred),
 * then the three towers rise behind the roof, the windows light up, and the
 * mark settles into the lockup while the wordmark and tagline come in.
 *
 * One linear clock (ms) drives everything, on the UI thread, so the motion
 * stays smooth while the JS thread loads the session. Only transforms and
 * opacity change; the artwork itself is never redrawn.
 *
 * Reduce Motion: the clock starts at the end, so the finished lockup shows.
 */
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import {
  ACCENT,
  ACCENT_PATH,
  type Box,
  DOOR_PATH,
  HOUSE_CENTER,
  HOUSE_PATH,
  LETTERS,
  LOCKUP,
  MARK,
  RULES,
  TAGLINE,
  TAGLINE_PATH,
  TAGLINE_STROKE,
  TOWERS,
  WINDOW_SIZE,
  WINDOWS,
  WORD_BAND,
} from "@/design/launch/launch-logo-paths";
import { useSvgId } from "@/design/LiquidGlass";
import { launchLogo } from "@/theme/tokens";
import { useColorSchemeName } from "@/theme/use-theme-colors";

/** Length of the whole sequence. */
export const LAUNCH_LOGO_MS = 1650;

/**
 * dp per artwork unit of the opening house. The native splash images are drawn
 * at the same scale (192 dp canvas, `imageWidth: 192` in app.config.ts): change
 * them together or the handoff jumps.
 */
const OPENING_SCALE = 0.36;
const LOCKUP_WIDTH_RATIO = 0.8;
const LOCKUP_MAX_WIDTH = 380;

const EASE_OUT = Easing.bezierFn(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezierFn(0.77, 0, 0.175, 1);

/** 0 → 1 while the clock runs from `start` to `start + duration`. */
function phase(clock: number, start: number, duration: number): number {
  "worklet";
  return Math.min(1, Math.max(0, (clock - start) / duration));
}

type Clock = { clock: SharedValue<number> };

/** Absolute position of an artwork box inside `origin`, in dp. */
function place(box: Box, origin: { x: number; y: number }, scale: number) {
  return {
    position: "absolute" as const,
    left: (box.x - origin.x) * scale,
    top: (box.y - origin.y) * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

function Art({ box, children }: { box: Box; children: ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}>
      {children}
    </Svg>
  );
}

function GradientPath({ path, colors }: { path: string; colors: readonly [string, string] }) {
  const id = useSvgId("launch");
  return (
    <>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors[0]} />
          <Stop offset="1" stopColor={colors[1]} />
        </LinearGradient>
      </Defs>
      <Path d={path} fill={`url(#${id})`} />
    </>
  );
}

/** Slides its content up into a clipping box. */
function Rise({
  clock,
  start,
  duration,
  distance,
  children,
}: Clock & { start: number; duration: number; distance: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: distance * (1 - EASE_OUT(phase(clock.get(), start, duration))) }],
  }));
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

function Tower({
  clock,
  start,
  tower,
  colors,
}: Clock & {
  start: number;
  tower: { box: Box; path: string };
  colors: readonly [string, string];
}) {
  const { box, path } = tower;
  return (
    <View style={[place(box, MARK, OPENING_SCALE), styles.clip]}>
      <Rise clock={clock} start={start} duration={560} distance={box.height * OPENING_SCALE}>
        <Art box={box}>
          <GradientPath path={path} colors={colors} />
        </Art>
      </Rise>
    </View>
  );
}

function WindowPane({ clock, index, color }: Clock & { index: number; color: string }) {
  const start = 440 + index * 60;
  const style = useAnimatedStyle(() => {
    const p = EASE_OUT(phase(clock.get(), start, 260));
    return { opacity: p, transform: [{ scale: 0.7 + 0.3 * p }] };
  });
  const { x, y } = WINDOWS[index] ?? WINDOWS[0];
  const box = { x, y, width: WINDOW_SIZE, height: WINDOW_SIZE };
  return <Animated.View style={[place(box, MARK, OPENING_SCALE), { backgroundColor: color }, style]} />;
}

/** The H mark. Laid out at its opening (largest) size so it only ever scales down. */
function Mark({ clock, scale }: Clock & { scale: number }) {
  const c = launchLogo[useColorSchemeName()];
  // Offsets of the mark's centre from the stage centre, in dp.
  const centerX = MARK.x + MARK.width / 2;
  const centerY = MARK.y + MARK.height / 2;
  const fromX = (centerX - HOUSE_CENTER.x) * OPENING_SCALE;
  const fromY = (centerY - HOUSE_CENTER.y) * OPENING_SCALE;
  const toX = (centerX - (LOCKUP.x + LOCKUP.width / 2)) * scale;
  const toScale = scale / OPENING_SCALE;

  const style = useAnimatedStyle(() => {
    const p = EASE_IN_OUT(phase(clock.get(), 640, 560));
    return {
      transform: [
        { translateX: fromX + (toX - fromX) * p },
        { translateY: fromY * (1 - p) },
        { scale: 1 + (toScale - 1) * p },
      ],
    };
  });

  return (
    <Animated.View style={[styles.mark, style]}>
      <Tower clock={clock} start={60} tower={TOWERS.center} colors={c.towerCenter} />
      <Tower clock={clock} start={150} tower={TOWERS.left} colors={c.towerLeft} />
      <Tower clock={clock} start={220} tower={TOWERS.right} colors={c.towerRight} />
      <View style={styles.fill}>
        <Art box={MARK}>
          <Path d={DOOR_PATH} fill={c.door} />
          <GradientPath path={HOUSE_PATH} colors={c.house} />
        </Art>
      </View>
      {WINDOWS.map((pane, index) => (
        <WindowPane key={`${pane.x}-${pane.y}`} clock={clock} index={index} color={c.window[index < 2 ? 0 : 1]} />
      ))}
    </Animated.View>
  );
}

function Wordmark({ clock, scale }: Clock & { scale: number }) {
  const c = launchLogo[useColorSchemeName()];
  return LETTERS.map(({ x, width, path, stroke }, index) => {
    const box = { x, width, ...WORD_BAND };
    return (
      <View key={x} style={[place(box, LOCKUP, scale), styles.clip]}>
        <Rise clock={clock} start={1020 + index * 30} duration={400} distance={box.height * scale}>
          <Art box={box}>
            {stroke ? (
              <Path d={path} fill="none" stroke={c.word} strokeWidth={stroke} />
            ) : (
              <Path d={path} fill={c.word} />
            )}
          </Art>
        </Rise>
      </View>
    );
  });
}

/** The triangle in the last A lights up like one more window. */
function Accent({ clock, scale }: Clock & { scale: number }) {
  const c = launchLogo[useColorSchemeName()];
  const style = useAnimatedStyle(() => {
    const p = EASE_OUT(phase(clock.get(), 1390, 260));
    return { opacity: p, transform: [{ scale: 0.7 + 0.3 * p }] };
  });
  return (
    <Animated.View style={[place(ACCENT, LOCKUP, scale), style]}>
      <Art box={ACCENT}>
        <Path d={ACCENT_PATH} fill={c.accent} />
      </Art>
    </Animated.View>
  );
}

function Tagline({ clock, scale }: Clock & { scale: number }) {
  const c = launchLogo[useColorSchemeName()];
  const text = useAnimatedStyle(() => ({ opacity: EASE_OUT(phase(clock.get(), 1230, 380)) }));
  const rule = useAnimatedStyle(() => ({
    transform: [{ scaleX: EASE_OUT(phase(clock.get(), 1270, 380)) }],
  }));
  return (
    <>
      <Animated.View style={[place(TAGLINE, LOCKUP, scale), text]}>
        <Art box={TAGLINE}>
          <Path d={TAGLINE_PATH} fill="none" stroke={c.tagline} strokeWidth={TAGLINE_STROKE} strokeLinejoin="bevel" />
        </Art>
      </Animated.View>
      <Animated.View style={[place(RULES.left, LOCKUP, scale), styles.fromRight, rule]}>
        <Art box={RULES.left}>
          <Rect {...RULES.left} fill={c.tagline} />
        </Art>
      </Animated.View>
      <Animated.View style={[place(RULES.right, LOCKUP, scale), styles.fromLeft, rule]}>
        <Art box={RULES.right}>
          <Rect {...RULES.right} fill={c.tagline} />
        </Art>
      </Animated.View>
    </>
  );
}

/** Centre this on the screen: the native splash centres its image there too. */
export function LaunchLogo({ clock }: Clock) {
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(screenWidth * LOCKUP_WIDTH_RATIO, LOCKUP_MAX_WIDTH);
  const scale = width / LOCKUP.width;
  return (
    <View
      style={[styles.stage, { width, height: LOCKUP.height * scale }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Wordmark clock={clock} scale={scale} />
      <Accent clock={clock} scale={scale} />
      <Tagline clock={clock} scale={scale} />
      <Mark clock={clock} scale={scale} />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", justifyContent: "center" },
  mark: {
    position: "absolute",
    width: MARK.width * OPENING_SCALE,
    height: MARK.height * OPENING_SCALE,
  },
  fill: { ...StyleSheet.absoluteFill },
  clip: { overflow: "hidden" },
  fromLeft: { transformOrigin: "left" },
  fromRight: { transformOrigin: "right" },
});
