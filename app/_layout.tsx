import "@/i18n";
import "../global.css";

import { useFonts } from "expo-font";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider } from "heroui-native";
import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { OfflineBanner } from "@/components/OfflineBanner";
import { SessionGuard } from "@/components/SessionGuard";
import { ThemeBootstrap } from "@/components/ThemeBootstrap";
import { createAppQueryClient } from "@/lib/query-client";
import { displayFontMap } from "@/theme/fonts";

/** Extra gap below the status bar so toasts clear battery / Wi‑Fi icons. */
const TOAST_TOP_GAP = 12;

function AppProviders({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const config = useMemo(
    () => ({
      toast: {
        defaultProps: {
          placement: "top" as const,
          isSwipeable: true,
        },
        // Custom insets replace HeroUI defaults (do not get auto + safe-area).
        insets: {
          top: insets.top + TOAST_TOP_GAP,
          bottom: Math.max(insets.bottom, 8) + 112,
          left: Math.max(insets.left, 12),
          right: Math.max(insets.right, 12),
        },
      },
      devInfo: {
        stylingPrinciples: false,
      },
    }),
    [insets.top, insets.bottom, insets.left, insets.right],
  );

  return (
    <HeroUINativeProvider config={config}>{children}</HeroUINativeProvider>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => createAppQueryClient());
  const [fontsLoaded] = useFonts(displayFontMap);

  if (!fontsLoaded) {
    return <View className="flex-1 bg-background" />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeBootstrap>
          <AppProviders>
            <QueryClientProvider client={queryClient}>
              <StatusBar style="dark" />
              <SessionGuard />
              <OfflineBanner />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="otp" />
                <Stack.Screen name="signup" />
                <Stack.Screen name="unsupported-role" />
                <Stack.Screen name="+not-found" />
                <Stack.Screen name="(student)" />
                <Stack.Screen name="(parent)" />
                <Stack.Screen name="(warden)" />
              </Stack>
            </QueryClientProvider>
          </AppProviders>
        </ThemeBootstrap>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
