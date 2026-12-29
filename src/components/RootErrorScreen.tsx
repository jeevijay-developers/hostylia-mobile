import { useRouter, type ErrorBoundaryProps } from "expo-router";
import { LogOut, RotateCcw, TriangleAlert } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { authRoutes } from "@/features/auth/post-login";
import { signOutCompletely } from "@/features/auth/sign-out";
import { captureError } from "@/lib/sentry";
import { hideNativeSplash } from "@/lib/splash";
import { maxFontScale } from "@/theme/typography";
import { useCSSColor, useThemeColors } from "@/theme/use-theme-colors";

/** Same cap as `@/design/Button` labels: buttons grow, labels stay legible. */
const BUTTON_LABEL_MAX_SCALE = 1.8;

/**
 * Root error boundary screen (V16), exported as `ErrorBoundary` from
 * app/_layout.tsx. Expo Router renders it *instead of* the root layout, so
 * none of the layout's providers (HeroUI, TanStack Query, fonts) can be
 * assumed here: plain React Native + Uniwind classes only. i18next is a
 * global instance, so `useTranslation` still works.
 *
 * The error message is never shown (it may contain data); support gets the
 * Sentry event reference instead.
 */
export function RootErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  // Uniwind class names do not reach this third-party view.
  const background = useCSSColor("background");
  const [eventId, setEventId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"retry" | "signOut" | null>(null);

  useEffect(() => {
    hideNativeSplash();
    setEventId(captureError(error, { boundary: "root" }));
  }, [error]);

  function onTryAgain() {
    setBusy("retry");
    void retry().finally(() => setBusy(null));
  }

  function onSignOut() {
    setBusy("signOut");
    void (async () => {
      try {
        // The layout that owned the query cache is unmounted, so there is no cache to clear.
        await signOutCompletely();
      } finally {
        // Remount the layout signed out, then land on login.
        await retry();
        try {
          router.replace(authRoutes.login);
        } catch {
          // SessionGuard redirects on SIGNED_OUT if navigation is not ready yet.
        }
        setBusy(null);
      }
    })();
  }

  const isBusy = busy !== null;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={["top", "left", "right", "bottom"]}>
        {/* Scrolls so both actions stay reachable at accessibility text sizes on small phones (QA UX-4). */}
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 32,
            paddingVertical: 32,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View
            className="mb-6 h-16 w-16 items-center justify-center rounded-2xl bg-default"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <TriangleAlert size={32} color={colors.warning} strokeWidth={1.8} />
          </View>

          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={maxFontScale.title1}
            className="text-center text-2xl font-bold text-foreground"
          >
            {t("errorBoundary.title")}
          </Text>

          <Text className="mt-3 max-w-sm text-center text-base text-muted">
            {t("errorBoundary.description")}
          </Text>

          {eventId ? (
            <Text selectable className="mt-4 text-center text-xs text-muted">
              {t("errorBoundary.reference", { id: eventId.slice(0, 8) })}
            </Text>
          ) : null}

          <View className="mt-8 w-full max-w-sm gap-3">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isBusy, busy: busy === "retry" }}
              disabled={isBusy}
              onPress={onTryAgain}
              className="min-h-12 w-full flex-row flex-wrap items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 active:opacity-80"
            >
              {busy === "retry" ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <RotateCcw size={18} color={colors.primaryForeground} />
              )}
              <Text maxFontSizeMultiplier={BUTTON_LABEL_MAX_SCALE} className="text-center text-base font-semibold text-primary-foreground">
                {t("errorBoundary.tryAgain")}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: isBusy, busy: busy === "signOut" }}
              disabled={isBusy}
              onPress={onSignOut}
              className="min-h-12 w-full flex-row flex-wrap items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 py-3 active:opacity-80"
            >
              {busy === "signOut" ? (
                <ActivityIndicator color={colors.destructive} />
              ) : (
                <LogOut size={18} color={colors.destructive} />
              )}
              <Text maxFontSizeMultiplier={BUTTON_LABEL_MAX_SCALE} className="text-center text-base font-semibold text-destructive">
                {t("common.signOut")}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
