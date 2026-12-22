/**
 * Student Home, Liquid Glass redesign (2026-12). Home-only presentational
 * pieces (`InfoTile`, `FeesHero`, `QuickActionRow`, `MealCard`); the generic
 * ones (rows, section titles, header) live in the design kit (`@/design`).
 * `app/student/(tabs)/home/index.tsx` owns the data and the gating.
 *
 * Layering: frosted content cards (`FrostCard`) on the ambient ground. The
 * fees hero is a solid brand gradient: the one tinted, primary surface.
 */
import { BedDouble, Calendar, CalendarCheck, ChevronRight, Clock } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from "react-native-svg";

import { GlassHeroButton, GlassHeroSurface } from "@/design/glass/GlassHero";
import { GlassChevron, GlassIconWell } from "@/design/glass/GlassRows";
import { useGlassInk, type GlyphComponent } from "@/design/glass/shared";
import { FrostCard, FrostPill, useSvgId } from "@/design/LiquidGlass";
import { Skeleton } from "@/design/Skeleton";
import { MEAL_PHOTO } from "@/features/mess/meal-photo";
import { useGlassUi } from "@/theme/use-theme-colors";

// ─── Room / attendance tiles ────────────────────────────────────────────────

export function InfoTile({
  kind,
  label,
  value,
  valueSuffix,
  isLoading,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  kind: "room" | "attendance";
  label: string;
  value: string;
  valueSuffix?: string;
  isLoading?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const c = useGlassUi();
  const ink = useGlassInk();
  const well =
    kind === "room"
      ? { icon: BedDouble, fill: c.wellBlue, ink: c.wellBlueInk }
      : { icon: CalendarCheck, fill: c.wellMint, ink: c.wellMintInk };
  return (
    <FrostCard
      radius={20}
      style={styles.tile}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      <GlassIconWell icon={well.icon} fill={well.fill} color={well.ink} size={44} />
      <View style={styles.flex}>
        <Text style={[styles.tileLabel, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
        {isLoading ? (
          <Skeleton className="mt-1 h-4 w-20" />
        ) : (
          <Text style={[styles.tileValue, ink.body]} numberOfLines={1} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit>
            <Text style={styles.bold}>{value}</Text>
            {valueSuffix ? <Text>{valueSuffix}</Text> : null}
          </Text>
        )}
      </View>
      {onPress ? <GlassChevron /> : null}
    </FrostCard>
  );
}

// ─── Fees hero ──────────────────────────────────────────────────────────────

export type FeesHeroChip = "upcoming" | "overdue" | "paid";

export function FeesHero({
  title,
  chip,
  chipLabel,
  amount,
  amountA11y,
  dueLine,
  buttonLabel,
  buttonHint,
  onPress,
  isLoading,
  errorText,
  retryLabel,
  onRetry,
}: {
  title: string;
  chip?: FeesHeroChip;
  chipLabel?: string;
  amount?: string;
  amountA11y?: string;
  dueLine?: string | null;
  buttonLabel: string;
  buttonHint?: string;
  onPress: () => void;
  isLoading?: boolean;
  errorText?: string | null;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  const c = useGlassUi();
  const chipColors =
    chip === "overdue"
      ? { bg: c.heroDangerChipFill, fg: c.heroDangerChipInk }
      : chip === "paid"
        ? { bg: c.heroSuccessChipFill, fg: c.heroSuccessChipInk }
        : { bg: c.heroChipFill, fg: c.heroChipInk };
  const showRetry = !!errorText && !!onRetry;
  return (
    <GlassHeroSurface contentStyle={styles.heroBody}>
      <View style={styles.flex}>
        <View style={styles.heroTitleRow}>
          <Text style={[styles.heroTitle, { color: c.heroInk }]} maxFontSizeMultiplier={1.3}>
            {title}
          </Text>
          {chip && chipLabel ? (
            <View style={[styles.chip, { backgroundColor: chipColors.bg }]}>
              <Text style={[styles.chipText, { color: chipColors.fg }]} maxFontSizeMultiplier={1.2}>
                {chipLabel}
              </Text>
            </View>
          ) : null}
        </View>
        {isLoading ? (
          <View style={styles.heroLoading}>
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-4 w-24" />
          </View>
        ) : errorText ? (
          <Text style={[styles.heroDue, { color: c.heroInk, marginTop: 10 }]}>{errorText}</Text>
        ) : (
          <>
            <Text
              style={[styles.heroAmount, { color: c.heroInk }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              accessibilityLabel={amountA11y}
            >
              {amount}
            </Text>
            {dueLine ? (
              <View style={styles.heroDueRow}>
                <Calendar size={18} color={c.heroInk} strokeWidth={1.9} />
                <Text style={[styles.heroDue, { color: c.heroInk }]} maxFontSizeMultiplier={1.3}>
                  {dueLine}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </View>
      {isLoading ? null : (
        <GlassHeroButton
          label={showRetry ? (retryLabel ?? buttonLabel) : buttonLabel}
          accessibilityHint={showRetry ? undefined : buttonHint}
          onPress={showRetry ? onRetry! : onPress}
          style={styles.heroButton}
        />
      )}
    </GlassHeroSurface>
  );
}

// ─── Quick actions ──────────────────────────────────────────────────────────

export type GlassQuickAction = {
  key: string;
  label: string;
  icon: GlyphComponent;
  color: string;
  onPress: () => void;
};

export function QuickActionRow({ actions }: { actions: readonly GlassQuickAction[] }) {
  const ink = useGlassInk();
  if (actions.length === 0) return null;
  return (
    <View style={styles.actions}>
      {actions.map((a) => {
        const Icon = a.icon;
        return (
          <FrostCard key={a.key} radius={20} style={styles.action} onPress={a.onPress} accessibilityLabel={a.label}>
            <Icon size={30} color={a.color} strokeWidth={1.9} />
            <Text style={[styles.actionLabel, ink.body]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
              {a.label}
            </Text>
          </FrostCard>
        );
      })}
    </View>
  );
}

// ─── Meal ───────────────────────────────────────────────────────────────────

/** The thali photo on the right, cut with the mockup's sweeping curve. */
function MealPhoto() {
  const id = useSvgId("meal");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const w = size?.w ?? 0;
  const h = size?.h ?? 0;
  const r = 21;
  // Curve from the bottom-left corner up to ~30% across the top edge.
  const clip = `M${w * 0.3} 0 L${w - r} 0 Q${w} 0 ${w} ${r} L${w} ${h - r} Q${w} ${h} ${w - r} ${h} L0 ${h} C ${w * 0.15} ${h * 0.93}, ${w * 0.2} ${h * 0.62}, ${w * 0.24} ${h * 0.36} C ${w * 0.26} ${h * 0.2}, ${w * 0.27} ${h * 0.05}, ${w * 0.3} 0 Z`;
  return (
    <View
      pointerEvents="none"
      style={styles.mealPhoto}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size ? (
        <Svg width={w} height={h}>
          <Defs>
            <ClipPath id={id}>
              <Path d={clip} />
            </ClipPath>
          </Defs>
          <SvgImage
            href={MEAL_PHOTO}
            x="0"
            y="0"
            width={w}
            height={h}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id})`}
          />
        </Svg>
      ) : null}
    </View>
  );
}

export function MealCard({
  title,
  time,
  items,
  actionLabel,
  onPress,
  isLoading,
  showPhoto = true,
}: {
  title: string;
  time?: string | null;
  items?: string | null;
  actionLabel: string;
  onPress: () => void;
  isLoading?: boolean;
  showPhoto?: boolean;
}) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <FrostCard radius={22} style={styles.meal}>
      {showPhoto ? <MealPhoto /> : null}
      <View style={[styles.mealBody, showPhoto && styles.mealBodyWithPhoto]}>
        <Text style={[styles.cardTitle, ink.title]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        {isLoading ? (
          <View style={styles.mealLoading}>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-36" />
          </View>
        ) : (
          <>
            {time ? (
              <View style={styles.mealTimeRow}>
                <Clock size={18} color={c.inkSecondary} strokeWidth={1.9} />
                <Text style={[styles.mealText, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {time}
                </Text>
              </View>
            ) : null}
            {items ? (
              <Text style={[styles.mealText, ink.muted]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                {items}
              </Text>
            ) : null}
          </>
        )}
        <FrostPill onPress={onPress} accessibilityLabel={actionLabel} style={styles.mealPill}>
          <Text style={[styles.pillText, { color: c.pillInk }]} maxFontSizeMultiplier={1.2}>
            {actionLabel}
          </Text>
          <ChevronRight size={16} color={c.pillInk} strokeWidth={2.2} />
        </FrostPill>
      </View>
    </FrostCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: "700" },

  tile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 12, paddingLeft: 11, paddingRight: 6, minHeight: 72 },
  tileLabel: { fontSize: 10.8, lineHeight: 14.4 },
  tileValue: { fontSize: 13.2, lineHeight: 17.6, marginTop: 1 },

  heroBody: { flexDirection: "row", alignItems: "flex-end", gap: 12, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 20 },
  heroTitleRow: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  heroTitle: { fontSize: 16.8, lineHeight: 21.6, fontWeight: "700" },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontSize: 10.4, fontWeight: "700" },
  heroAmount: { fontSize: 30.4, lineHeight: 36.8, fontWeight: "800", letterSpacing: -0.5, marginTop: 4, fontVariant: ["tabular-nums"] },
  heroDueRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  heroDue: { fontSize: 12.8, lineHeight: 16.8 },
  heroLoading: { gap: 8, marginTop: 10 },
  heroButton: { paddingHorizontal: 26, marginBottom: 2 },

  actions: { flexDirection: "row", gap: 9 },
  action: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, paddingHorizontal: 4, minHeight: 74 },
  actionLabel: { fontSize: 10.8, lineHeight: 14.4, textAlign: "center" },

  meal: { minHeight: 118, overflow: "visible" },
  mealPhoto: { position: "absolute", top: 0, right: 0, bottom: 0, width: "54%" },
  mealBody: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, gap: 3 },
  mealBodyWithPhoto: { paddingRight: "46%" },
  mealLoading: { gap: 6, marginVertical: 6 },
  mealTimeRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  mealText: { fontSize: 12, lineHeight: 16 },
  mealPill: { marginTop: 8 },
  cardTitle: { fontSize: 14.4, lineHeight: 19.2 },
  pillText: { fontSize: 12, fontWeight: "600" },
});
