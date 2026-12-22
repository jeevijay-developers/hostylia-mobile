/**
 * Small Liquid Glass pieces shared by the student Mess screen and its sheets:
 * - `useMealLabel()`: translated meal name ("Lunch").
 * - `useMealGlyph()`: a meal's glyph + its accent colour on glass.
 * - `MealWell`: the meal glyph in a frosted well.
 * - `ServeTimeLine`: clock + serve time ("12:30 pm" / "Time not set").
 * - `RatingChip`: the gold "★ 4/5" capsule, spoken with its caption.
 * - `InlineError`: compact danger empty state with Retry.
 */
import { CircleAlert, Clock, Star } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { EmptyState, GlassChip, GlassIconWell, type GlyphComponent } from "@/design";
import { formatServeTime, mealVisual, starCaptionKey, type MealKey } from "@/features/mess/model";
import { APP_LOCALE } from "@/lib/format";
import type { GlassUiColors } from "@/theme/tokens";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Translated meal name ("Lunch"). */
export function useMealLabel(): (meal: string) => string {
  const { t } = useTranslation();
  return (meal) => t(`mess.meal.${mealVisual(meal).key}`);
}

/** Meal accent on glass (web tones: breakfast amber, lunch green, snacks violet, dinner blue). */
const MEAL_INK: Record<MealKey, keyof GlassUiColors> = {
  BREAKFAST: "actionKyc",
  LUNCH: "actionLeave",
  SNACKS: "actionNotices",
  DINNER: "actionIssue",
  OTHER: "accentInk",
};

/** A meal's glyph and its accent colour on glass. */
export function useMealGlyph(): (meal: string) => { icon: GlyphComponent; color: string } {
  const c = useGlassUi();
  return (meal) => {
    const visual = mealVisual(meal);
    return { icon: visual.icon, color: c[MEAL_INK[visual.key]] };
  };
}

/** The meal glyph in a frosted well (decorative). */
export function MealWell({ meal, size = 44 }: { meal: string; size?: number }) {
  const glyph = useMealGlyph()(meal);
  return <GlassIconWell icon={glyph.icon} color={glyph.color} size={size} />;
}

/** Clock + serve time; serve_time is ONE time (never an invented range). */
export function ServeTimeLine({ time }: { time: string | null }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const label = formatServeTime(time, APP_LOCALE) ?? t("mess.timeNotSet");
  return (
    <View style={styles.timeRow}>
      <Clock size={15} color={c.inkSecondary} strokeWidth={2} />
      <Text style={[styles.time, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}

/** Gold "★ 4/5", spoken as "Your rating: Good, 4 out of 5". */
export function RatingChip({ rating }: { rating: number }) {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t("mess.rating.a11y", { face: t(starCaptionKey(rating)), rating })}>
      <GlassChip tone="warning" size="sm" icon={Star} label={t("mess.rating.short", { rating })} />
    </View>
  );
}

/** Compact danger state with Retry (a section failed to load). */
export function InlineError({ label, onRetry }: { label: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={CircleAlert}
      tone="danger"
      title={label}
      action={{ label: t("common.retry"), onPress: onRetry }}
      isCompact
    />
  );
}

const styles = StyleSheet.create({
  timeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  time: { fontSize: 11.6, lineHeight: 15.2 },
});
