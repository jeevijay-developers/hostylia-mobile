import { Stack } from "expo-router";

import { PUSH_ANIMATION } from "@/features/shell/header";
import { useReleaseSplash } from "@/lib/splash";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Signed-out and pre-workspace screens: login, OTP, access pending, web hand-off. */
export default function AuthLayout() {
  // Reached directly (deep link / redirect): nothing else to wait for.
  useReleaseSplash();
  const background = useCSSColor("background");
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: PUSH_ANIMATION, contentStyle: { backgroundColor: background } }}
    />
  );
}
