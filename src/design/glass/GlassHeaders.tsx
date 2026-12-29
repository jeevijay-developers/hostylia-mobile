/**
 * In-content Liquid Glass headers (the screen's native header is hidden):
 * - `TabRootHeader`: a tab ROOT, one row: a big title (screen name, or the
 *   Home greeting) with an optional subtitle on the left, the glass bell
 *   (unread dot) + avatar ring on the right (no logo).
 *   Presentational: `StudentTabHeader` (features/student) wires the data.
 * - `GlassScreenHeader`: a PUSHED screen. Glass back button, big title and
 *   an optional right action ("‹ Profile", "‹ Fees").
 * - `GlassHeaderRow`: that row alone (back or `left`, title, right), also
 *   drawn by the Stack header of pushed student screens.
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
                { borderColor: c.cardRim },
                pressed && styles.pressed,
              ]}
            >
              <StorageAvatar path={avatar.photoPath} name={avatar.name} size="md" isDecorative />
            </Pressable>
          ) : null}
        </View>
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
  /** Right action, e.g. a `GlassCircleButton` (edit). */
  right?: ReactNode;
  isInsideScrollView?: boolean;
};

export function GlassScreenHeader({ title, onBack, backLabel, right, isInsideScrollView = true }: GlassScreenHeaderProps) {
  const router = useRouter();
  const top = useHeaderTop(isInsideScrollView);
  return (
    <View style={{ paddingTop: top - TOP_GAP }}>
      <GlassHeaderRow title={title} onBack={onBack ?? (() => router.back())} backLabel={backLabel} right={right} />
    </View>
  );
}

/** "‹ Title … right": the header row of a pushed screen. No back button without `onBack` or `left`. */
export function GlassHeaderRow({
  title,
  onBack,
  backLabel,
  left,
  right,
}: {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  /** Replaces the back button (e.g. Close on a cold deep link). */
  left?: ReactNode;
  right?: ReactNode;
}) {
  const { t } = useTranslation();
  const ink = useGlassInk();
  return (
    <View style={styles.pushedRow}>
      {left ??
        (onBack ? (
          <GlassCircleButton icon={ChevronLeft} onPress={onBack} accessibilityLabel={backLabel ?? t("common.back")} />
        ) : null)}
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
  pressed: { opacity: 0.9 },
  titleBlock: { flex: 1, gap: 2 },
  title: { fontSize: 21.6, lineHeight: 26.4, letterSpacing: -0.3 },
  subtitle: { fontSize: 12.8, lineHeight: 16.8 },
  pushedRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: TOP_GAP, paddingBottom: 6, minHeight: TOP_GAP + 52 },
  pushedTitle: { flex: 1, fontSize: 24, lineHeight: 28.8, letterSpacing: -0.3 },
});
