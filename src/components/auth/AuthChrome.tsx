/**
 * Signed-out chrome (login, OTP) in the Liquid Glass look, light and dark:
 *
 * - `AuthScaffold`: the ambient glass ground with the glass "buildings"
 *   along the bottom, a keyboard-avoiding scroll column capped at a readable
 *   width on tablets. The buildings step aside while the keyboard is open
 *   (the window shrinks on Android and they would rise under the fields).
 * - `AuthBrandHeader`: the centred Hostylia lockup, an optional glass back
 *   button, then a left-aligned big title and subtitle; shrinks while the
 *   keyboard is open.
 * - `AuthCard`: the frosted form card with the lit top / bottom edges.
 * - `AuthFooterLink`: "Prompt  Action" line ("New here? Apply to a hostel").
 * - `ContactSupportLink`: "Need help signing in? Contact support" (mail to
 *   the support address, with the address shown if no mail app opens).
 *
 * Content surfaces are frosted (no live blur); only the back button is
 * navigation-layer glass.
 */
import { ChevronLeft } from "lucide-react-native";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useOpenLegalUrl } from "@/components/LegalLinks";
import {
  AmbientBackground,
  BrandLockup,
  FrostCard,
  GlassCircleButton,
  GlassCityBackdrop,
  haptics,
  PAGE_PADDING,
  useKeyboardVisible,
  useSvgId,
} from "@/design";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Content column width cap (phones fill the width; tablets stay readable). */
const MAX_CONTENT_WIDTH = 460;
const CARD_RADIUS = 28;

// ─── Scaffold ───────────────────────────────────────────────────────────────

export function AuthScaffold({
  scrollRef,
  onScrollY,
  children,
}: {
  scrollRef?: RefObject<ScrollView | null>;
  onScrollY?: (y: number) => void;
  children: ReactNode;
}) {
  const isKeyboardVisible = useKeyboardVisible();
  return (
    <View style={styles.flex}>
      <AmbientBackground />
      {isKeyboardVisible ? null : <GlassCityBackdrop height="30%" />}
      <SafeAreaView style={styles.flex} edges={["top", "left", "right", "bottom"]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            showsVerticalScrollIndicator={false}
            onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
            scrollEventThrottle={16}
          >
            <View style={styles.column}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// ─── Header ─────────────────────────────────────────────────────────────────

export function AuthBrandHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle?: string;
  /** Shows a glass back button left of the lockup. */
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  // Keyboard open: smaller lockup and title, no subtitle, so the focused
  // field (or the OTP boxes) stays above the keyboard on short phones.
  const compact = useKeyboardVisible();
  return (
    <View style={compact ? styles.headerCompact : styles.header}>
      <View style={styles.lockupRow}>
        {onBack ? (
          <GlassCircleButton
            icon={ChevronLeft}
            onPress={onBack}
            accessibilityLabel={t("common.back")}
            size={44}
            style={styles.back}
          />
        ) : null}
        <BrandLockup height={compact ? 40 : 58} />
      </View>
      <View style={styles.titles}>
        <Text
          accessibilityRole="header"
          style={[compact ? styles.titleCompact : styles.title, { color: c.ink }]}
          maxFontSizeMultiplier={1.3}
        >
          {title}
        </Text>
        {subtitle && !compact ? (
          <Text style={[styles.subtitle, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ─── Card ───────────────────────────────────────────────────────────────────

/** A lit edge: a short cyan streak fading out at both ends, with a soft halo. */
function EdgeStreak({ edge, style }: { edge: "top" | "bottom"; style: ViewStyle }) {
  const c = useGlassUi();
  const id = useSvgId("edge");
  return (
    <View pointerEvents="none" style={[styles.streak, edge === "top" ? styles.streakTop : styles.streakBottom, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={c.sheetStreak} stopOpacity={0} />
            <Stop offset="0.6" stopColor={c.sheetStreak} stopOpacity={1} />
            <Stop offset="1" stopColor={c.sheetStreak} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" rx={3} fill={`url(#${id})`} opacity={0.28} />
        <Rect x="0" y="2" width="100%" height="2" rx={1} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** The frosted form card (login, OTP). */
export function AuthCard({ children }: { children: ReactNode }) {
  const c = useGlassUi();
  return (
    <FrostCard radius={CARD_RADIUS} style={[styles.card, { boxShadow: `0px 12px 32px ${c.cardShadow}` }]}>
      <EdgeStreak edge="top" style={styles.streakTopSpan} />
      <EdgeStreak edge="bottom" style={styles.streakBottomSpan} />
      {children}
    </FrostCard>
  );
}

// ─── Footer links ───────────────────────────────────────────────────────────

export function AuthFooterLink({
  prompt,
  action,
  onPress,
  accessibilityHint,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  const c = useGlassUi();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${prompt} ${action}`}
      accessibilityHint={accessibilityHint}
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      style={({ pressed }) => [styles.footerLink, pressed && styles.pressed]}
    >
      <Text style={[styles.footerText, { color: c.ink }]} maxFontSizeMultiplier={1.4}>
        {prompt}{"  "}
        <Text style={[styles.footerAction, { color: c.linkInk }]}>{action}</Text>
      </Text>
    </Pressable>
  );
}

/** "Need help signing in? Contact support": opens a mail to the support address. */
export function ContactSupportLink() {
  const { t } = useTranslation();
  const open = useOpenLegalUrl();
  return (
    <AuthFooterLink
      prompt={t("login.needHelp")}
      action={t("login.contactSupport")}
      accessibilityHint={t("login.contactSupportHint")}
      onPress={() => open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("login.supportSubject"))}`)}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: PAGE_PADDING + 4, paddingTop: 28, paddingBottom: 32 },
  column: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center", gap: 20 },

  header: { gap: 40, paddingBottom: 6 },
  headerCompact: { gap: 16 },
  lockupRow: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  back: { position: "absolute", left: 0 },
  titles: { gap: 6, paddingHorizontal: 4 },
  title: { fontSize: 27.2, lineHeight: 32, fontWeight: "800", letterSpacing: -0.6 },
  titleCompact: { fontSize: 20.8, lineHeight: 25.6, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { fontSize: 14.4, lineHeight: 19.2 },

  card: { padding: 22, gap: 18 },
  streak: { position: "absolute", height: 6 },
  streakTop: { top: -3 },
  streakBottom: { bottom: -3 },
  streakTopSpan: { left: "30%", right: "6%" },
  streakBottomSpan: { left: "12%", right: "38%" },

  footerLink: { minHeight: 44, alignItems: "center", justifyContent: "center", alignSelf: "center", paddingHorizontal: 12 },
  footerText: { fontSize: 12.8, lineHeight: 17.6, textAlign: "center" },
  footerAction: { fontWeight: "700" },
  pressed: { opacity: 0.6 },
});
