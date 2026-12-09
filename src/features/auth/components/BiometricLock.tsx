import { useQueryClient } from "@tanstack/react-query";
import { Fingerprint, LogOut, ScanFace } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Button } from "@/design/Button";
import { haptics } from "@/design/haptics";
import { supabase } from "@/lib/supabase";

import {
  authenticateBiometric,
  decideLaunchLock,
  disableBiometricAndUnlock,
  getBiometricAvailability,
  markUnlocked,
  useAppLock,
  type BiometricKind,
} from "../biometric";
import { signOutCompletely } from "../sign-out";
import { AuthStatusScreen } from "./AuthStatusScreen";

/**
 * Launch lock (V5). Mounted once in the root layout, above the navigator, so a
 * deep link cannot skip it. Renders nothing unless the user turned the setting
 * on and a session exists.
 */
export function BiometricLock() {
  const lock = useAppLock();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<BiometricKind>("none");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const prompted = useRef(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      await decideLaunchLock(Boolean(data.session));
    })();
  }, []);

  const unlock = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const outcome = await authenticateBiometric({
        promptMessage: t("auth.biometric.prompt"),
        cancelLabel: t("common.cancel"),
      });
      if (outcome === "success") {
        haptics.success();
        markUnlocked();
      } else if (outcome === "unavailable") await disableBiometricAndUnlock();
      else {
        if (outcome === "failed") haptics.error();
        setFailed(outcome === "failed");
      }
    } finally {
      setBusy(false);
    }
  }, [t]);

  useEffect(() => {
    if (lock !== "locked" || prompted.current) return;
    prompted.current = true;
    void getBiometricAvailability().then((a) => setKind(a.kind));
    void unlock();
  }, [lock, unlock]);

  if (lock !== "locked") return null;

  const Icon = kind === "face" ? ScanFace : Fingerprint;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <AuthStatusScreen
        icon={Icon}
        title={t("auth.biometric.lockedTitle")}
        subtitle={failed ? t("auth.biometric.failed") : t("auth.biometric.lockedSubtitle")}
        tone={failed ? "danger" : "brand"}
      >
        <View className="gap-3">
          <Button
            label={t("auth.biometric.unlock")}
            icon={Icon}
            size="lg"
            isFullWidth
            isDisabled={busy}
            onPress={() => void unlock()}
          />
          <Button
            label={t("common.signOut")}
            icon={LogOut}
            variant="danger-soft"
            size="lg"
            isFullWidth
            isDisabled={busy}
            onPress={() => {
              void (async () => {
                await signOutCompletely(queryClient);
                markUnlocked();
              })();
            }}
          />
        </View>
      </AuthStatusScreen>
    </View>
  );
}
