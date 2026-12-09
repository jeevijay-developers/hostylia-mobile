import { Fingerprint, ScanFace } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Switch, View } from "react-native";

import { IconWell } from "@/design/IconWell";
import { Text } from "@/design/Text";
import { haptics } from "@/design/haptics";
import { useCSSColor } from "@/theme/use-theme-colors";

import {
  getBiometricAvailability,
  isBiometricUnlockEnabled,
  setBiometricUnlockEnabled,
  type BiometricAvailability,
} from "../biometric";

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
  const [availability, setAvailability] = useState<BiometricAvailability | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void Promise.all([getBiometricAvailability(), isBiometricUnlockEnabled()]).then(([a, on]) => {
      if (!mounted) return;
      setAvailability(a);
      setEnabled(on && a.available);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!availability || availability.kind === "none") return null;

  const Icon = availability.kind === "face" ? ScanFace : Fingerprint;
  const hint =
    message ?? (availability.available ? t("auth.biometric.settingHint") : t("auth.biometric.notEnrolled"));

  async function onToggle(next: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await setBiometricUnlockEnabled(next, {
        promptMessage: t("auth.biometric.confirmPrompt"),
        cancelLabel: t("common.cancel"),
      });
      setEnabled(res.enabled);
      if (res.enabled === next) haptics.selection();
      if (next && !res.enabled && res.outcome === "unavailable") {
        setMessage(t("auth.biometric.notEnrolled"));
      }
    } finally {
      setBusy(false);
    }
  }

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
          value={enabled}
          onValueChange={(v) => void onToggle(v)}
          disabled={busy || !availability.available}
          trackColor={{ true: primary, false: track }}
          accessibilityLabel={t("auth.biometric.settingTitle")}
          accessibilityHint={hint}
        />
      </View>
    </>
  );
}
