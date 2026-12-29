/**
 * Signed-out chrome (login, OTP) in the Liquid Glass look, light and dark:
 *
 * - `AuthScaffold`: the ambient glass ground with the glass "buildings"
 *   along the bottom, a keyboard-avoiding scroll column capped at a readable
 *   width on tablets. The backdrop is sized to the screen, not the window, so
 *   it stays put behind the keyboard.
 * - `AuthBrandHeader`: the centred Hostylia lockup, an optional glass back
 *   button, then a left-aligned big title and
 *   the subtitle. One fixed size: opening the keyboard moves nothing.
 * - `AuthCard`: the frosted form card with the lit top / bottom edges.
 * - `AskWardenNote`: who to ask when sign-in fails (plain text, no link).
 *
 * Content surfaces are frosted (no live blur); only the back button is
 * navigation-layer glass.
 */
import { ChevronLeft } from "lucide-react-native";
import { type ReactNode, type RefObject, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import {
  AmbientBackground,
  BrandLockup,
  FrostCard,
  GlassCircleButton,
  GlassCityBackdrop,
  PAGE_PADDING,
  useSvgId,
} from "@/design";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Content column width cap (phones fill the width; tablets stay readable). */
const MAX_CONTENT_WIDTH = 460;
const CARD_RADIUS = 28;
const PADDING_TOP = 20;
const PADDING_BOTTOM = 32;

// ─── Scaffold ───────────────────────────────────────────────────────────────

export function AuthScaffold({
  scrollRef,
  onScrollY,
  keyboardHeight = 0,
  isCentered = false,
  children,
}: {
  scrollRef?: RefObject<ScrollView | null>;
  onScrollY?: (y: number) => void;
  /** Android: extra scroll room, so the last control can clear the keyboard. */
  keyboardHeight?: number;
  /** Centres the column vertically (login). Taller content still scrolls. */
  isCentered?: boolean;
  children: ReactNode;
}) {
  // Re-renders on rotation; the keyboard never changes the screen height.
  const { width } = useWindowDimensions();
  // Tallest viewport seen at this width, i.e. without the keyboard: centring in
  // it keeps the column still when the keyboard opens and shrinks the viewport.
  const [viewport, setViewport] = useState({ width, height: 0 });
  const fullHeight = viewport.width === width ? viewport.height : 0;
  const screenHeight = Dimensions.get("screen").height;
  const extraScroll = Platform.OS === "android" ? keyboardHeight : 0;
  return (
    <View style={styles.flex}>
      <AmbientBackground />
      <View pointerEvents="none" style={[styles.backdrop, { height: screenHeight }]}>
        <GlassCityBackdrop height="30%" />
      </View>
      <SafeAreaView style={styles.flex} edges={["top", "left", "right", "bottom"]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={[styles.scrollContent, extraScroll > 0 && { paddingBottom: PADDING_BOTTOM + extraScroll }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            showsVerticalScrollIndicator={false}
            onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
            scrollEventThrottle={16}
            onLayout={
              isCentered
                ? (e) => {
                    const { height } = e.nativeEvent.layout;
                    if (height > fullHeight) setViewport({ width, height });
                  }
                : undefined
            }
          >
            <View
              style={[
                styles.column,
                isCentered && styles.centered,
                isCentered && { minHeight: Math.max(0, fullHeight - PADDING_TOP - PADDING_BOTTOM) },
              ]}
            >{children}</View>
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
  return (
    <View style={styles.header}>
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
        <BrandLockup height={48} />
      </View>
      <View style={styles.titles}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        {subtitle ? (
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
    <FrostCard radius={CARD_RADIUS} style={styles.card}>
      <EdgeStreak edge="top" style={styles.streakTopSpan} />
      <EdgeStreak edge="bottom" style={styles.streakBottomSpan} />
      {children}
    </FrostCard>
  );
}

// ─── Footer note ────────────────────────────────────────────────────────────

/** "Can't sign in? Ask your hostel warden…": accounts come from the hostel, not from Hostylia support. */
export function AskWardenNote() {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <Text style={[styles.footerText, { color: c.ink }]} maxFontSizeMultiplier={1.4}>
      <Text style={styles.footerPrompt}>{t("login.cantSignIn")}</Text> {t("login.askWarden")}
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0 },
  scrollContent: { flexGrow: 1, paddingHorizontal: PAGE_PADDING + 4, paddingTop: PADDING_TOP, paddingBottom: PADDING_BOTTOM },
  column: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center", gap: 20 },
  centered: { flexGrow: 1, justifyContent: "center" },

  header: { gap: 24, paddingBottom: 2 },
  lockupRow: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  back: { position: "absolute", left: 0 },
  titles: { gap: 6, paddingHorizontal: 4 },
  title: { fontSize: 24, lineHeight: 29.6, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { fontSize: 14.4, lineHeight: 19.2 },

  card: { padding: 22, gap: 18 },
  streak: { position: "absolute", height: 6 },
  streakTop: { top: -3 },
  streakBottom: { bottom: -3 },
  streakTopSpan: { left: "30%", right: "6%" },
  streakBottomSpan: { left: "12%", right: "38%" },

  footerText: { fontSize: 13, lineHeight: 19, textAlign: "center", paddingHorizontal: 12 },
  footerPrompt: { fontWeight: "700" },
});
