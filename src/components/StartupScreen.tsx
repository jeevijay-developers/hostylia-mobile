import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { hideNativeSplash, useStartupReady } from "@/lib/splash";

const logo = require("../../assets/brand/hostylia-launch-logo.png");
export function StartupScreen() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const ready = useStartupReady();
  const [laidOut, setLaidOut] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [entrance] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!laidOut || reduceMotion) return;
    const animation = Animated.timing(entrance, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [entrance, laidOut, reduceMotion]);

  useEffect(() => {
    if (!laidOut) return;
    const minimum = setTimeout(() => setMinimumElapsed(true), 650);
    const maximum = setTimeout(() => setTimedOut(true), 6000);
    return () => {
      clearTimeout(minimum);
      clearTimeout(maximum);
    };
  }, [laidOut]);

  if (timedOut || (minimumElapsed && ready)) return null;

  return (
    <View
      style={styles.screen}
      onLayout={() => {
        hideNativeSplash();
        setLaidOut(true);
      }}
      accessibilityViewIsModal
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
    >
      <Animated.View
        style={[
          styles.logo,
          !reduceMotion && {
            opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
            transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <Image source={logo} style={styles.image} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FAFAFA",
  },
  logo: {
    width: "88%",
    maxWidth: 390,
    aspectRatio: 480 / 320,
  },
  image: {
    width: "100%",
    height: "100%",
  },
});
