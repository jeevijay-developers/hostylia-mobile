/**
 * "Continue with Google" and the "or" line above it. Colours and logo follow
 * Google's sign-in branding guidelines (tokens `googleBrand`); only the capsule
 * shape is ours, to match the other sign-in buttons.
 */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Path } from "react-native-svg";

import { haptics } from "@/design";
import { googleBrand } from "@/theme/tokens";
import { useColorSchemeName, useGlassUi } from "@/theme/use-theme-colors";

const HEIGHT = 58;
const LOGO = 20;

export function GoogleSignInButton({
  onPress,
  isLoading,
  isDisabled,
}: {
  onPress: () => void;
  isLoading: boolean;
  isDisabled: boolean;
}) {
  const { t } = useTranslation();
  const c = googleBrand[useColorSchemeName()];
  const inactive = isLoading || isDisabled;
  return (
    <Pressable
      onPress={() => {
        haptics.impact();
        onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={t("auth.continueWithGoogle")}
      accessibilityState={{ disabled: inactive, busy: isLoading }}
      testID="login-google-cta"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.fill, borderColor: c.rim },
        isDisabled && !isLoading && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {isLoading ? <ActivityIndicator size="small" color={c.ink} /> : <GoogleLogo />}
      <Text style={[styles.label, { color: c.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {t("auth.continueWithGoogle")}
      </Text>
    </Pressable>
  );
}

export function OrDivider() {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={styles.or}>
      <View style={[styles.line, { backgroundColor: c.divider }]} />
      <Text style={[styles.orText, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
        {t("auth.or")}
      </Text>
      <View style={[styles.line, { backgroundColor: c.divider }]} />
    </View>
  );
}

function GoogleLogo() {
  const c = googleBrand.logo;
  return (
    <Svg width={LOGO} height={LOGO} viewBox="0 0 48 48">
      <Path
        fill={c.red}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill={c.blue}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill={c.yellow}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill={c.green}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderWidth: 1,
    borderCurve: "continuous",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 24,
    alignSelf: "stretch",
  },
  label: { fontSize: 16, fontWeight: "600", flexShrink: 1 },
  pressed: { opacity: 0.92 },
  disabled: { opacity: 0.5 },
  or: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  orText: { fontSize: 13, lineHeight: 18 },
});
