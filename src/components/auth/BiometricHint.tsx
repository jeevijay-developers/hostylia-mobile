/**
 * "After you sign in, you can unlock Hostylia with face unlock / your
 * fingerprint" (login), shown only when the device has a biometric enrolled.
 */
import { Fingerprint, ScanFace } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { GlassNote } from "@/design";
import { getBiometricAvailability, type BiometricKind } from "@/features/auth/biometric";

export function BiometricHint() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<BiometricKind>("none");

  useEffect(() => {
    let active = true;
    void getBiometricAvailability().then((a) => {
      if (active && a.available) setKind(a.kind);
    });
    return () => {
      active = false;
    };
  }, []);

  if (kind === "none") return null;
  const method = kind === "face" ? t("login.biometricFace") : t("login.biometricFingerprint");
  return (
    <View accessible accessibilityRole="text" style={styles.wrap}>
      <GlassNote icon={kind === "face" ? ScanFace : Fingerprint} isFramed>
        {t("login.biometricHint", { method })}
      </GlassNote>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 4 },
});
