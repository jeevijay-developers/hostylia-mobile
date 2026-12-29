import * as WebBrowser from "expo-web-browser";
import { useCallback } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { appAlert, GlassCheckbox, useNotify } from "@/design";
import {
  ACCOUNT_DELETION_URL,
  PRIVACY_POLICY_URL,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO,
  TERMS_OF_SERVICE_URL,
} from "@/lib/legal";
import { useGlassUi } from "@/theme/use-theme-colors";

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
          appAlert(t("legal.emailSupport"), t("legal.emailFallback", { email: SUPPORT_EMAIL }));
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
    appAlert(t("legal.deleteAccountTitle"), t("legal.deleteAccountBody"), [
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

/**
 * Sign-in consent: a checkbox with "I agree to Hostylia's Terms of Service and
 * Privacy Policy". Tapping the sentence toggles it; the two names open the
 * documents. The login screen asks for it when the primary button is tapped unticked.
 */
export function TermsConsent({
  value,
  onValueChange,
  isDisabled = false,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const open = useOpenLegalUrl();
  const link = [styles.link, { color: c.linkInk }];

  return (
    <View style={styles.consent}>
      <GlassCheckbox
        value={value}
        onValueChange={onValueChange}
        isDisabled={isDisabled}
        accessibilityLabel={t("auth.consentA11y")}
        style={styles.checkbox}
      />
      <Text
        style={[styles.consentText, { color: c.inkSecondary }]}
        maxFontSizeMultiplier={1.6}
        onPress={isDisabled ? undefined : () => onValueChange(!value)}
        suppressHighlighting
      >
        {t("auth.consentPrefix")}{" "}
        <Text style={link} accessibilityRole="link" onPress={() => open(TERMS_OF_SERVICE_URL)}>
          {t("auth.termsService")}
        </Text>{" "}
        {t("auth.termsAnd")}{" "}
        <Text style={link} accessibilityRole="link" onPress={() => open(PRIVACY_POLICY_URL)}>
          {t("auth.privacyPolicy")}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  consent: { flexDirection: "row", alignItems: "center" },
  checkbox: { marginLeft: -10 },
  consentText: { flex: 1, fontSize: 11.2, lineHeight: 16 },
  link: { fontWeight: "600" },
});
