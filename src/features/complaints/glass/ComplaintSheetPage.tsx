/**
 * ComplaintSheetPage: a pushed form route drawn as a glass sheet (mockup 14).
 *
 * The ambient ground fills the screen; the painted sheet ground (rim, glow,
 * streak) starts just under the status bar with rounded top corners, and
 * holds a keyboard-aware scroll view: big title + glass close button, then
 * the form. A pushed route rather than a native form sheet: the form opens
 * gorhom sheets (category, photo source) that must stack above it, and a
 * multiline input needs the keyboard-aware scroll on Android.
 */
import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  AmbientBackground,
  GlassCircleButton,
  GlassSheetGround,
  PAGE_PADDING,
  SHEET_RADIUS,
  useScreenBottomPadding,
} from "@/design";
import { useGlassUi } from "@/theme/use-theme-colors";

const SHEET_TOP_GAP = 10;

export function ComplaintSheetPage({
  title,
  onClose,
  children,
  overlay,
}: {
  /** Already-translated; announced as a header. */
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Rendered outside the scroll view (sheets opened from the form). */
  overlay?: ReactNode;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const insets = useSafeAreaInsets();
  const bottomPadding = useScreenBottomPadding();
  return (
    <View style={styles.flex}>
      <AmbientBackground />
      <View style={[styles.sheet, { marginTop: insets.top + SHEET_TOP_GAP }]}>
        <GlassSheetGround hasRim pointerEvents="none" style={StyleSheet.absoluteFill} />
        {/* Clip scrolled content to the rounded top; the ground's rim glow stays outside. */}
        <View style={styles.clip}>
          <KeyboardAwareScroll
            contentInsetAdjustmentBehavior="never"
            // A plain object: KeyboardAwareScroll reads paddingBottom as its base.
            contentContainerStyle={{ ...styles.content, paddingBottom: bottomPadding }}
          >
            <View style={styles.header}>
              <Text style={[styles.title, { color: c.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
                {title}
              </Text>
              <GlassCircleButton icon={X} size={46} accessibilityLabel={t("common.close")} onPress={onClose} />
            </View>
            {children}
          </KeyboardAwareScroll>
        </View>
      </View>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: { flex: 1 },
  clip: { flex: 1, borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS, overflow: "hidden" },
  content: { paddingHorizontal: PAGE_PADDING + 4, paddingTop: 22, gap: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 24, lineHeight: 28.8, fontWeight: "700", letterSpacing: -0.3 },
});
