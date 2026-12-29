// First: Sentry must be up before any other module is evaluated (sentry-init.ts).
import "@/lib/sentry-init";
import "@/i18n";
import "../global.css";

import { QueryClientProvider } from "@tanstack/react-query";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useNavigationContainerRef,
  type ErrorBoundaryProps,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider } from "heroui-native";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { AppDialogHost } from "@/design/AppDialog";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RootErrorScreen } from "@/components/RootErrorScreen";
import { SessionGuard } from "@/components/SessionGuard";
import { StartupScreen } from "@/components/StartupScreen";
import { ThemeBootstrap } from "@/components/ThemeBootstrap";
import { BiometricLock } from "@/features/auth/components/BiometricLock";
import { configurePushPresentation } from "@/features/push/presentation";
import { PushBindings } from "@/features/push/PushBindings";
import { PushPrimingHost } from "@/features/push/PushPrimingHost";
import { PUSH_ANIMATION, useActionSheetOptions } from "@/features/shell/header";
import { installAppLifecycle } from "@/lib/app-active";
import { createAppQueryClient } from "@/lib/query-client";
import { holdSplash } from "@/lib/splash";
import {
  isSentryEnabled,
  registerNavigationContainer,
  Sentry,
  setSentryUser,
} from "@/lib/sentry";
import { supabase } from "@/lib/supabase";
import { useColorSchemeName, useCSSColor, useNavColors } from "@/theme/use-theme-colors";

// Hand off the native splash once the in-app startup screen has laid out.
holdSplash();

// Foreground push presentation (Phase 6): installed before any push can arrive.
configurePushPresentation();

// AppState wiring (src/lib/app-active.ts): query polls pause and the Supabase
// token refresh stops in the background; Realtime channels close after a grace.
installAppLifecycle();

/** Root error boundary (V16): friendly copy with "Try again" and "Sign out". */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RootErrorScreen {...props} />;
}

/** Navigation tracing and the opaque user id for Sentry; renders nothing. */
function SentryBindings() {
  const navigationRef = useNavigationContainerRef();

  useEffect(() => {
    registerNavigationContainer(navigationRef);
  }, [navigationRef]);

  useEffect(() => {
    if (!isSentryEnabled) return;
    void supabase.auth.getSession().then(({ data }) => {
      setSentryUser(data.session?.user.id ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSentryUser(session?.user.id ?? null);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  return null;
}

/**
 * Status-bar icons follow the resolved theme: the OS setting or the in-app
 * light/dark override (Uniwind), so they stay readable on Android edge-to-edge.
 */
function ThemedStatusBar() {
  const { statusBarStyle } = useNavColors();
  return <StatusBar style={statusBarStyle} />;
}

/**
 * Gives React Navigation the app's own colours. Without it every screen that
 * does not paint its own background shows the library's light grey, also in
 * dark mode (unreadable light text on "Access pending").
 */
function NavigationTheme({ children }: { children: ReactNode }) {
  const isDark = useColorSchemeName() === "dark";
  const { headerBackground, headerTitle } = useNavColors();
  const background = useCSSColor("background");
  const border = useCSSColor("border");
  const primary = useCSSColor("primary");
  const theme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary, background, card: headerBackground, text: headerTitle, border },
    };
  }, [isDark, primary, background, headerBackground, headerTitle, border]);
  return <ThemeProvider value={theme}>{children}</ThemeProvider>;
}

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

/** The root Stack; a component so its sheet options can read theme colours. */
function RootStack() {
  const actionSheetOptions = useActionSheetOptions();
  const background = useCSSColor("background");
  return (
    <Stack
      // Between shells (startup, sign in, a role) a fade; the shared pages slide in like any pushed page.
      screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: background } }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="+not-found" />
      <Stack.Screen name="student" />
      <Stack.Screen name="warden" />
      <Stack.Screen name="parent" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="accountant" />
      {/* Shared across roles; each sets its own native header. */}
      <Stack.Screen name="notifications" options={{ animation: PUSH_ANIMATION }} />
      <Stack.Screen name="change-password" options={{ animation: PUSH_ANIMATION }} />
      <Stack.Screen name="notification-settings" options={{ animation: PUSH_ANIMATION }} />
      {/* Notification priming (Phase 6): a full-height sheet over the role shell. */}
      <Stack.Screen name="push-priming" options={actionSheetOptions} />
    </Stack>
  );
}

function RootLayout() {
  return (
    <>
      <SentryBindings />
      <RootContent />
    </>
  );
}

function RootContent() {
  const [queryClient] = useState(() => createAppQueryClient());

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeBootstrap>
          <AppProviders>
            <QueryClientProvider client={queryClient}>
              <ThemedStatusBar />
              <SessionGuard />
              <PushBindings />
              <OfflineBanner />
              <NavigationTheme>
                <RootStack />
              </NavigationTheme>
              <PushPrimingHost />
              <BiometricLock />
              <AppDialogHost />
            </QueryClientProvider>
          </AppProviders>
        </ThemeBootstrap>
      </SafeAreaProvider>
      <StartupScreen />
    </GestureHandlerRootView>
  );
}

export default isSentryEnabled ? Sentry.wrap(RootLayout) : RootLayout;
