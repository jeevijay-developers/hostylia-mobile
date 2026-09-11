import { Alert, Linking, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ACCOUNT_DELETION_URL,
  PRIVACY_POLICY_URL,
  SUPPORT_MAILTO,
  TERMS_OF_SERVICE_URL,
} from "@/lib/legal";
import { useThemeColors } from "@/theme/use-theme-colors";

async function openUrl(url: string) {
  const can = await Linking.canOpenURL(url);
  if (can) await Linking.openURL(url);
}

export function LegalLinks({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  function onDeleteAccount() {
    Alert.alert(
      t("legal.deleteAccountTitle"),
      t("legal.deleteAccountBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("legal.openWebForm"),
          onPress: () => void openUrl(ACCOUNT_DELETION_URL),
        },
        {
          text: t("legal.emailSupport"),
          onPress: () => void openUrl(SUPPORT_MAILTO),
        },
      ],
    );
  }

  const linkStyle = {
    color: colors.primary,
    fontSize: compact ? 12 : 13,
    fontWeight: "600" as const,
    textDecorationLine: "underline" as const,
  };

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <Pressable
          onPress={() => void openUrl(TERMS_OF_SERVICE_URL)}
          accessibilityRole="link"
          accessibilityLabel={t("auth.termsService")}
        >
          <Text style={linkStyle}>{t("auth.termsService")}</Text>
        </Pressable>
        <Pressable
          onPress={() => void openUrl(PRIVACY_POLICY_URL)}
          accessibilityRole="link"
          accessibilityLabel={t("auth.privacyPolicy")}
        >
          <Text style={linkStyle}>{t("auth.privacyPolicy")}</Text>
        </Pressable>
        <Pressable
          onPress={onDeleteAccount}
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
