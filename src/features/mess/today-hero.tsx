/**
 * Mess hero (mockup 13): a frosted "Today's meal / Lunch" card (utensils
 * well, meal name, serve-time chip), then the meal photo card with the
 * meal's items and the day's status ("Breakfast served · Lunch next", meal
 * count). The featured meal is the next one up, else an untimed one, else
 * the last served (same rule as Home). Failed loads never read as "0 meals".
 */
import type { TFunction } from "i18next";
import { Image } from "expo-image";
import { CalendarX, CircleAlert, CircleCheck, Clock, Utensils } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { FrostCard, GlassChip, GlassIconWell, Skeleton, useGlassInk, type GlassChipTone, type GlyphComponent } from "@/design";
import { useMealLabel } from "@/features/mess/glass-bits";
import { MEAL_PHOTO } from "@/features/mess/meal-photo";
import {
  featuredMeal,
  formatServeTime,
  heroSummary,
  joinMenuItems,
  menuItemNames,
  menuTitle,
  type HeroSummary,
  type ScheduledMeal,
} from "@/features/mess/model";
import { APP_LOCALE } from "@/lib/format";
import { useGlassUi } from "@/theme/use-theme-colors";

type StatusChip = { tone: GlassChipTone; icon: GlyphComponent; text: string };

function summaryChip(summary: HeroSummary, label: (meal: string) => string, t: TFunction): StatusChip {
  switch (summary.kind) {
    case "none":
      return { tone: "neutral", icon: CalendarX, text: t("mess.hero.none") };
    case "servedNext":
      return { tone: "info", icon: Clock, text: t("mess.hero.servedNext", { served: label(summary.served), next: label(summary.next) }) };
    case "nextAt":
      return {
        tone: "info",
        icon: Clock,
        text: t("mess.hero.nextAt", { next: label(summary.next), time: formatServeTime(summary.time, APP_LOCALE) ?? "" }),
      };
    case "allServed":
      return { tone: "success", icon: CircleCheck, text: t("mess.hero.allServed") };
    case "lastServed":
      return { tone: "success", icon: CircleCheck, text: t("mess.hero.lastServed", { served: label(summary.served) }) };
    case "noTimes":
      return { tone: "neutral", icon: Clock, text: t("mess.hero.noTimes") };
  }
}

export function MessTodayHero({
  schedule,
  isLoading,
  isError,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  isLoading: boolean;
  isError: boolean;
}) {
  const { t } = useTranslation();
  const label = useMealLabel();
  const featured = isLoading || isError ? null : featuredMeal(schedule);
  const menu = featured?.meal.menu ?? null;
  const time = menu ? formatServeTime(menu.serve_time, APP_LOCALE) : null;

  return (
    <View style={styles.stack}>
      <HeroCard
        eyebrow={t("mess.hero.todayMeal")}
        isLoading={isLoading}
        title={isError ? null : menu ? label(menu.meal) : t("mess.hero.none")}
        isMessage={!isError && !menu}
        timeChip={time}
        errorText={isError ? t("mess.hero.error") : null}
      />
      {menu ? (
        <MealPhotoCard
          items={joinMenuItems(menuItemNames(menu)) || menuTitle(menu) || t("mess.itemsNotListed")}
          status={summaryChip(heroSummary(schedule), label, t)}
          count={t("mess.hero.count", { count: schedule.length })}
        />
      ) : null}
    </View>
  );
}

function HeroCard({
  eyebrow,
  title,
  isMessage,
  timeChip,
  errorText,
  isLoading,
}: {
  eyebrow: string;
  /** Meal name, a no-menu message (`isMessage`), or null on error. */
  title: string | null;
  isMessage: boolean;
  timeChip: string | null;
  errorText: string | null;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <FrostCard radius={24} style={styles.hero}>
      <GlassIconWell icon={Utensils} size={56} iconSize={30} />
      <View style={[styles.vDivider, { backgroundColor: c.divider }]} />
      <View style={styles.flex}>
        <Text style={[styles.eyebrow, { color: c.inkTertiary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {eyebrow}
        </Text>
        {isLoading ? (
          <View accessibilityLabel={t("common.loading")} style={styles.heroLoading}>
            <Skeleton className="h-7 w-28 rounded-lg" />
          </View>
        ) : errorText ? (
          <View style={styles.heroError}>
            {/* Never a meal name or "0 meals" for a failed load. */}
            <GlassChip tone="danger" size="sm" icon={CircleAlert} label={errorText} />
          </View>
        ) : title ? (
          <Text
            accessibilityRole="header"
            style={[isMessage ? styles.heroMessage : styles.heroTitle, ink.title]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.3}
          >
            {title}
          </Text>
        ) : null}
      </View>
      {timeChip && !isLoading ? (
        <View style={styles.timeChip}>
          <GlassChip label={timeChip} />
        </View>
      ) : null}
    </FrostCard>
  );
}

function MealPhotoCard({ items, status, count }: { items: string; status: StatusChip; count: string }) {
  const ink = useGlassInk();
  return (
    <FrostCard radius={24} style={styles.photoCard}>
      <Image source={MEAL_PHOTO} style={styles.photo} contentFit="cover" accessible={false} />
      <View style={styles.photoBody}>
        <Text style={[styles.items, ink.body]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
          {items}
        </Text>
        <View style={styles.statusRow}>
          <View style={styles.shrink}>
            <GlassChip tone={status.tone} size="sm" icon={status.icon} label={status.text} />
          </View>
          <Text style={[styles.count, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {count}
          </Text>
        </View>
      </View>
    </FrostCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  shrink: { flexShrink: 1 },
  vDivider: { width: 1, alignSelf: "stretch", marginVertical: 6 },

  hero: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16, paddingLeft: 16, paddingRight: 14, minHeight: 92 },
  eyebrow: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  heroTitle: { fontSize: 22.4, lineHeight: 27.2, letterSpacing: -0.3 },
  heroMessage: { fontSize: 14.4, lineHeight: 19.2 },
  heroLoading: { marginTop: 6 },
  heroError: { marginTop: 6 },
  timeChip: { flexShrink: 0 },

  photoCard: { overflow: "hidden" },
  photo: { height: 168, width: "100%" },
  photoBody: { gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  items: { fontSize: 12.8, lineHeight: 17.6 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  count: { fontSize: 11.6, lineHeight: 15.2, flexShrink: 0 },
});
