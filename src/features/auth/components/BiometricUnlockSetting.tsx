import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Switch, View } from "react-native";

import { IconWell } from "@/design/IconWell";
import { Text } from "@/design/Text";
import { useCSSColor } from "@/theme/use-theme-colors";

import { useBiometricUnlock } from "../use-biometric-unlock";

/**
 * Settings row for the optional biometric unlock (off by default), styled as
 * a grouped-list row. Hidden entirely when the device has no biometric
 * hardware; disabled with a hint when nothing is enrolled.
 *
 * `separator` is rendered above the row only when the row itself renders, so
 * a grouped list never shows a dangling hairline on devices without Face ID.
 */
export function BiometricUnlockSetting({ separator }: { separator?: ReactNode }) {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const track = useCSSColor("border");
  const biometric = useBiometricUnlock();

  if (!biometric) return null;
  const { icon: Icon, hint } = biometric;

  return (
    <>
      {separator}
      <View className="flex-row items-center gap-3 px-4 py-3" style={{ minHeight: 56 }}>
        <IconWell icon={Icon} tone="brand" />
        <View className="min-w-0 flex-1">
          <Text variant="body" className="font-medium">
            {t("auth.biometric.settingTitle")}
          </Text>
          <Text variant="footnote" color="muted">
            {hint}
          </Text>
        </View>
        <Switch
          value={biometric.isEnabled}
          onValueChange={biometric.setEnabled}
          disabled={biometric.isDisabled}
          trackColor={{ true: primary, false: track }}
          accessibilityLabel={t("auth.biometric.settingTitle")}
          accessibilityHint={hint}
        />
      </View>
    </>
  );
}
