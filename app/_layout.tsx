import "@/i18n";
import "../global.css";

import { useFonts } from "expo-font";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider } from "heroui-native/provider";
import { useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  SafeAreaListener,
  SafeAreaProvider,
} from "react-native-safe-area-context";
import { Uniwind } from "uniwind";

import { ThemeBootstrap } from "@/components/ThemeBootstrap";
import { createAppQueryClient } from "@/lib/query-client";
import { displayFontMap } from "@/theme/fonts";

export default function RootLayout() {
  const [queryClient] = useState(() => createAppQueryClient());
  const [fontsLoaded] = useFonts(displayFontMap);

  if (!fontsLoaded) {
    return <View className="flex-1 bg-background" />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SafeAreaListener
          onChange={({ insets }) => {
            Uniwind.updateInsets(insets);
          }}
        >
          <ThemeBootstrap>
            <HeroUINativeProvider>
              <QueryClientProvider client={queryClient}>
                <StatusBar style="auto" />
                <Stack screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="login" />
                  <Stack.Screen name="otp" />
                  <Stack.Screen name="signup" />
                  <Stack.Screen name="unsupported-role" />
                  <Stack.Screen name="(student)" />
                  <Stack.Screen name="(parent)" />
                  <Stack.Screen name="(warden)" />
                </Stack>
              </QueryClientProvider>
            </HeroUINativeProvider>
          </ThemeBootstrap>
        </SafeAreaListener>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
