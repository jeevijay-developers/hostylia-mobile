/**
 * State of the optional biometric unlock setting (off by default), shared by
 * the grouped-list `BiometricUnlockSetting` and the student Profile hub.
 * `null` while loading or when the device has no biometric hardware (the
 * row is hidden then). Without anything enrolled the switch is disabled and
 * the hint says so.
 */
import { Fingerprint, ScanFace, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { haptics } from "@/design/haptics";

import {
  getBiometricAvailability,
  isBiometricUnlockEnabled,
  setBiometricUnlockEnabled,
  type BiometricAvailability,
} from "./biometric";

export interface BiometricUnlockState {
  icon: LucideIcon;
  /** Explanation under the title (or the latest failure). */
  hint: string;
  isEnabled: boolean;
  /** A toggle is running, or nothing is enrolled. */
  isDisabled: boolean;
  setEnabled: (next: boolean) => void;
}

export function useBiometricUnlock(): BiometricUnlockState | null {
  const { t } = useTranslation();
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

  async function toggle(next: boolean) {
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

  return {
    icon: availability.kind === "face" ? ScanFace : Fingerprint,
    hint: message ?? (availability.available ? t("auth.biometric.settingHint") : t("auth.biometric.notEnrolled")),
    isEnabled: enabled,
    isDisabled: busy || !availability.available,
    setEnabled: (next) => void toggle(next),
  };
}
