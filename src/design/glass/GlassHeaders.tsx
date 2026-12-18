/**
 * In-content Liquid Glass headers (the screen's native header is hidden):
 * - `TabRootHeader`: a tab ROOT. Row 1: the Hostylia lockup (left) and the
 *   glass bell (unread dot) + avatar ring (right). Row 2: a big title
 *   (screen name, or the Home greeting) and an optional subtitle.
 *   Presentational: `StudentTabHeader` (features/student) wires the data.
 * - `GlassScreenHeader`: a PUSHED screen. Glass back button, big title and
 *   an optional right action ("‹ Profile", "‹ Fees").
 *
 * Top inset: inside a `Screen` (auto content insets), iOS already clears the
 * status bar, so only Android adds the safe-area top. Outside a scroll view
 * pass `isInsideScrollView={false}` to add it on both platforms.
 */
import { useRouter } from "expo-router";
import { Bell, ChevronLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StorageAvatar } from "@/design/Avatar";
import { BrandLockup } from "@/design/BrandLockup";
import { GlassCircleButton } from "@/design/glass/GlassCircleButton";
import { useGlassInk } from "@/design/glass/shared";
import { haptics } from "@/design/haptics";
import { useGlassUi } from "@/theme/use-theme-colors";

const TOP_GAP = 14;

function useHeaderTop(isInsideScrollView: boolean): number {
  const insets = useSafeAreaInsets();
  return (Platform.OS === "ios" && isInsideScrollView ? 0 : insets.top) + TOP_GAP;
}

export type TabRootHeaderAvatar = {
  name: string | null | undefined;
  photoPath: string | null | undefined;
  onPress: () => void;
  accessibilityLabel: string;
};

export type TabRootHeaderProps = {
  /** Big title: the screen name, or the Home greeting. */
  title: string;
  /** Muted line under the title ("Manage your outing passes", "Residency • City"). */
  subtitle?: string | null;
  /** Unread notifications; > 0 shows the bell dot. */
  unread: number;
  onBell: () => void;
  bellLabel: string;
  /** Avatar ring at the far right (opens Profile & Settings). */
  avatar?: TabRootHeaderAvatar;
  isInsideScrollView?: boolean;
};

export function TabRootHeader({
  title,
  subtitle,
  unread,
  onBell,
  bellLabel,
  avatar,
  isInsideScrollView = true,
}: TabRootHeaderProps) {
  const c = useGlassUi();
  const ink = useGlassInk();
  const top = useHeaderTop(isInsideScrollView);
  return (
    <View style={[styles.root, { paddingTop: top }]}>
      <View style={styles.brandRow}>
        <BrandLockup height={38} />
        <View style={styles.actions}>
          <GlassCircleButton icon={Bell} onPress={onBell} accessibilityLabel={bellLabel} hasDot={unread > 0} />
          {avatar ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                avatar.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={avatar.accessibilityLabel}
              hitSlop={4}
              style={({ pressed }) => [
                styles.avatarRing,
                { borderColor: c.cardRim, boxShadow: `0px 6px 16px ${c.cardShadow}` },
                pressed && styles.pressed,
              ]}
            >
              <StorageAvatar path={avatar.photoPath} name={avatar.name} size="md" isDecorative />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.titleBlock}>
        <Text style={[styles.title, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export type GlassScreenHeaderProps = {
  title: string;
  /** Default: `router.back()`. */
  onBack?: () => void;
  /** Spoken name of the back button. Default "Back". */
  backLabel?: string;
  /** Right action, e.g. a `GlassCircleButton` (settings sliders). */
  right?: ReactNode;
  isInsideScrollView?: boolean;
};

export function GlassScreenHeader({ title, onBack, backLabel, right, isInsideScrollView = true }: GlassScreenHeaderProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const ink = useGlassInk();
  const top = useHeaderTop(isInsideScrollView);
  return (
    <View style={[styles.pushedRow, { paddingTop: top }]}>
      <GlassCircleButton icon={ChevronLeft} onPress={onBack ?? (() => router.back())} accessibilityLabel={backLabel ?? t("common.back")} />
      <Text style={[styles.pushedTitle, ink.title]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10, paddingBottom: 6 },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatarRing: { borderRadius: 999, borderWidth: 2.5, padding: 1 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.97 }] },
  titleBlock: { gap: 2 },
  title: { fontSize: 27, lineHeight: 33, letterSpacing: -0.3 },
  subtitle: { fontSize: 16, lineHeight: 21 },
  pushedRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingBottom: 6 },
  pushedTitle: { flex: 1, fontSize: 30, lineHeight: 36, letterSpacing: -0.3 },
});
