import { Stack } from "expo-router";

import { useReleaseSplash } from "@/lib/splash";

/** Signed-out and pre-workspace screens: login, OTP, access pending, web hand-off. */
export default function AuthLayout() {
  // Reached directly (deep link / redirect): nothing else to wait for.
  useReleaseSplash();
  return <Stack screenOptions={{ headerShown: false }} />;
}
