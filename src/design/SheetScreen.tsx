/**
 * SheetScreen: the body of a native form-sheet route (Profile & Settings,
 * Switch child, Emergency contact), styled like the in-app `Sheet`:
 * - On iOS 26 the sheet itself is Liquid Glass, so the body paints no ground
 *   (an opaque one would flatten it); below iOS 26 and on Android it paints
 *   the glass sheet ground (`GlassSheetGround`: blue gradient + streak).
 * - `contentInsetAdjustmentBehavior="never"` (the sheet has no bars) and
 *   bottom padding of the safe area + 32, so the last button clears the
 *   home indicator / Android 3-button navigation at the full detent.
 * - A large bold title, an optional subtitle and an optional glass close
 *   button. The native sheet draws its own grabber.
 */
import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cx } from "@/design/cx";
import { GlassCircleButton } from "@/design/glass/GlassCircleButton";
import { GlassSheetGround } from "@/design/glass/GlassSheetGround";
import { hasLiquidGlass } from "@/design/GlassSurface";
import { useGlassUi } from "@/theme/use-theme-colors";

export type SheetScreenProps = {
  /** Already-translated. */
  title: string;
  subtitle?: string;
  /** Shows a close (X) button with this spoken label. */
  closeLabel?: string;
  onClose?: () => void;
  /** Overrides the default `gap-4` between sections. */
  contentClassName?: string;
  children: ReactNode;
};

export function SheetScreen({ title, subtitle, closeLabel, onClose, contentClassName, children }: SheetScreenProps) {
  const insets = useSafeAreaInsets();
  const c = useGlassUi();
  return (
    <View style={styles.flex}>
      {hasLiquidGlass ? null : <GlassSheetGround pointerEvents="none" style={StyleSheet.absoluteFill} />}
      <ScrollView
        style={styles.flex}
        contentContainerClassName={cx("gap-4 px-4 pt-3", contentClassName)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        contentInsetAdjustmentBehavior="never"
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.row}>
            <Text style={[styles.title, { color: c.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
              {title}
            </Text>
            {closeLabel && onClose ? (
              <GlassCircleButton icon={X} size={44} accessibilityLabel={closeLabel} onPress={onClose} />
            ) : null}
          </View>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.6}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 4, paddingTop: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 21.6, lineHeight: 26.4, fontWeight: "700", letterSpacing: -0.3 },
  subtitle: { fontSize: 12, lineHeight: 16 },
});
