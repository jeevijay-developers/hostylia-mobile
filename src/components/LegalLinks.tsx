import * as WebBrowser from "expo-web-browser";
import { useCallback } from "react";
import { Alert, Linking, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useNotify } from "@/design";
import {
  ACCOUNT_DELETION_URL,
  PRIVACY_POLICY_URL,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO,
  TERMS_OF_SERVICE_URL,
} from "@/lib/legal";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useThemeColors } from "@/theme/use-theme-colors";

/**
 * Opens a legal / support URL. `onFail` runs when nothing could open it.
 *
 * - http(s): the in-app browser (Custom Tab / SFSafariViewController), never
 *   `Linking.openURL`, so a hostylia.com page always renders as the web page
 *   and can never be resolved back into this app as an App Link.
 * - mailto: handed straight to the OS. No `canOpenURL` gate: on Android 11+
 *   package visibility can hide mail apps from that check even when one is
 *   installed (plugins/with-upi-queries.js also declares the mailto queries).
 */
export async function openUrl(url: string, onFail?: () => void): Promise<void> {
  try {
    if (/^https?:\/\//i.test(url)) await WebBrowser.openBrowserAsync(url);
    else await Linking.openURL(url);
  } catch {
    onFail?.();
  }
}

/**
 * `openUrl` with user feedback: a failed web link shows a toast; a failed
 * mailto shows the support address so the user can still write to us.
 */
export function useOpenLegalUrl(): (url: string) => void {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    (url: string) => {
      void openUrl(url, () => {
        if (url.startsWith("mailto:")) {
          Alert.alert(t("legal.emailSupport"), t("legal.emailFallback", { email: SUPPORT_EMAIL }));
        } else {
          notify.error(t("legal.openFailed"));
        }
      });
    },
    [notify, t],
  );
}

/**
 * The account-deletion flow (Play / App Store requirement): explains what is
 * deleted, then offers a pre-filled support email (the actual request path)
 * or the public `/account-deletion` page that describes the process. That page
 * is information only, not a form (V2-RELEASE R3), so the button never calls
 * it one.
 */
export function useAccountDeletionPrompt(): () => void {
  const { t } = useTranslation();
  const open = useOpenLegalUrl();
  return useCallback(() => {
    Alert.alert(t("legal.deleteAccountTitle"), t("legal.deleteAccountBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("legal.howToDelete"),
        onPress: () => open(ACCOUNT_DELETION_URL),
      },
      {
        text: t("legal.emailSupport"),
        onPress: () => open(SUPPORT_MAILTO),
      },
    ]);
  }, [open, t]);
}

/** 44pt-tall link target; a small horizontal slop keeps neighbours apart. */
const LINK_TOUCH_STYLE = { minHeight: MIN_TOUCH_TARGET, justifyContent: "center" as const };
const LINK_HIT_SLOP = { left: 6, right: 6 };

export function LegalLinks({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const onDeleteAccount = useAccountDeletionPrompt();
  const open = useOpenLegalUrl();

  const linkStyle = {
    color: colors.primary,
    fontSize: compact ? 12 : 13,
    fontWeight: "600" as const,
    textDecorationLine: "underline" as const,
  };

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-center gap-x-3 gap-y-0">
        <Pressable
          onPress={() => open(TERMS_OF_SERVICE_URL)}
          style={LINK_TOUCH_STYLE}
          hitSlop={LINK_HIT_SLOP}
          accessibilityRole="link"
          accessibilityLabel={t("auth.termsService")}
        >
          <Text style={linkStyle}>{t("auth.termsService")}</Text>
        </Pressable>
        <Pressable
          onPress={() => open(PRIVACY_POLICY_URL)}
          style={LINK_TOUCH_STYLE}
          hitSlop={LINK_HIT_SLOP}
          accessibilityRole="link"
          accessibilityLabel={t("auth.privacyPolicy")}
        >
          <Text style={linkStyle}>{t("auth.privacyPolicy")}</Text>
        </Pressable>
        <Pressable
          onPress={onDeleteAccount}
          style={LINK_TOUCH_STYLE}
          hitSlop={LINK_HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel={t("legal.deleteAccountTitle")}
        >
          <Text style={linkStyle}>{t("legal.deleteAccountTitle")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function AuthLegalFooter() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View className="mt-6 items-center px-2">
      <Text
        style={{
          fontSize: 12,
          color: colors.mutedForeground,
          textAlign: "center",
          lineHeight: 18,
          marginBottom: 8,
        }}
      >
        {t("auth.termsPrefix")}
      </Text>
      <LegalLinks compact />
    </View>
  );
}
