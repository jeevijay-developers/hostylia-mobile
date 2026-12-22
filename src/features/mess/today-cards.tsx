/**
 * Mess "Today" sections on frosted cards:
 * - `TodayMenuCard`: one row per published meal (meal well, name, Served /
 *   Upcoming / Later + your rating, title, serve time, items, warden note),
 *   with "Rate <meal>" on meals inside the rating window.
 * - `WeeklySpecialCard`: the next titled menu of the coming week.
 * - `MealTimingsCard`: when each meal is served today (one time, no range).
 * Status is always colour + glyph + text.
 */
import { CalendarClock, CircleCheck, Clock, Hourglass, Star, UtensilsCrossed } from "lucide-react-native";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  EmptyState,
  FrostCard,
  GlassCardTitle,
  GlassChip,
  GlassDivider,
  GlassSectionTitle,
  RowPillButton,
  Skeleton,
  SkeletonText,
  useGlassInk,
  type GlassChipTone,
  type GlyphComponent,
} from "@/design";
import {
  InlineError,
  MealWell,
  RatingChip,
  ServeTimeLine,
  useMealGlyph,
  useMealLabel,
} from "@/features/mess/glass-bits";
import {
  formatServeTime,
  menuItemNames,
  menuNotes,
  menuTitle,
  type MealStatus,
  type MessMenuLike,
  type ScheduledMeal,
} from "@/features/mess/model";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { useGlassUi } from "@/theme/use-theme-colors";

const STATUS_CHIP: Partial<Record<MealStatus, { key: string; tone: GlassChipTone; icon: GlyphComponent }>> = {
  served: { key: "mess.status.served", tone: "success", icon: CircleCheck },
  upcoming: { key: "mess.status.upcoming", tone: "info", icon: Clock },
  later: { key: "mess.status.later", tone: "neutral", icon: Hourglass },
};

// ─── Today's menu ───────────────────────────────────────────────────────────

function MealRow({
  meal: { menu, status },
  rating,
  canRate,
  onRate,
}: {
  meal: ScheduledMeal;
  rating: number | undefined;
  canRate: boolean;
  onRate: () => void;
}) {
  const { t } = useTranslation();
  const ink = useGlassInk();
  const label = useMealLabel();
  const title = menuTitle(menu);
  const notes = menuNotes(menu);
  const items = menuItemNames(menu);
  const chip = STATUS_CHIP[status];

  return (
    <View style={styles.mealRow}>
      <View style={styles.mealHead}>
        <MealWell meal={menu.meal} />
        <View style={styles.flex}>
          <View style={styles.chipLine}>
            <Text style={[styles.mealName, ink.title]} maxFontSizeMultiplier={1.3}>
              {label(menu.meal)}
            </Text>
            {chip ? <GlassChip tone={chip.tone} size="sm" icon={chip.icon} label={t(chip.key)} /> : null}
            {rating !== undefined ? <RatingChip rating={rating} /> : null}
          </View>
          {title ? (
            <Text style={[styles.meta, ink.muted, styles.medium]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
              {title}
            </Text>
          ) : null}
          <ServeTimeLine time={menu.serve_time} />
        </View>
      </View>
      <Text
        style={[styles.body, items.length > 0 ? ink.body : ink.muted]}
        accessibilityLabel={items.length > 0 ? t("mess.itemsA11y", { items: items.join(", ") }) : undefined}
        maxFontSizeMultiplier={1.4}
      >
        {items.length > 0 ? items.join(", ") : t("mess.itemsNotListed")}
      </Text>
      {notes ? (
        <Text style={[styles.meta, ink.muted]} maxFontSizeMultiplier={1.4}>
          {notes}
        </Text>
      ) : null}
      {canRate ? (
        <View style={styles.rateRow}>
          <RowPillButton label={t("mess.feedback.rateMeal", { meal: label(menu.meal) })} onPress={onRate} />
        </View>
      ) : null}
    </View>
  );
}

export function TodayMenuCard({
  schedule,
  ratings,
  rateableIds,
  isLoading,
  isError,
  onRetry,
  onRate,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  ratings: ReadonlyMap<string, number>;
  /** Meals the student may rate right now (in the window, not rated, can write). */
  rateableIds: ReadonlySet<string>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRate: (menuId: string) => void;
}) {
  const { t } = useTranslation();
  let body: ReactNode;
  if (isLoading) {
    body = (
      <View style={styles.loading} accessibilityLabel={t("common.loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </View>
    );
  } else if (isError) {
    body = <InlineError label={t("mess.today.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <EmptyState
        icon={UtensilsCrossed}
        tone="brand"
        title={t("mess.today.emptyTitle")}
        description={t("mess.today.emptyBody")}
        isCompact
      />
    );
  } else {
    body = schedule.map((s, i) => (
      <Fragment key={s.menu.id}>
        {i > 0 ? <GlassDivider style={styles.inset} /> : null}
        <MealRow
          meal={s}
          rating={ratings.get(s.menu.id)}
          canRate={rateableIds.has(s.menu.id)}
          onRate={() => onRate(s.menu.id)}
        />
      </Fragment>
    ));
  }

  return (
    <View style={styles.section}>
      <GlassSectionTitle>{t("mess.today.title")}</GlassSectionTitle>
      <FrostCard radius={22} style={styles.listCard}>
        {body}
      </FrostCard>
    </View>
  );
}

// ─── Week special ───────────────────────────────────────────────────────────

export function WeeklySpecialCard({ menu }: { menu: MessMenuLike }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const label = useMealLabel();
  const title = menuTitle(menu) ?? label(menu.meal);
  const notes = menuNotes(menu);
  const items = menuItemNames(menu);
  const text = notes ?? (items.length > 0 ? items.join(", ") : null);
  const weekday = formatInProperty(menu.menu_date, null, { weekday: "long" }, APP_LOCALE);
  const date = formatInProperty(menu.menu_date, null, { weekday: "short", day: "numeric", month: "short" }, APP_LOCALE);
  const time = formatServeTime(menu.serve_time, APP_LOCALE);

  return (
    <View style={styles.section}>
      <GlassSectionTitle>{t("mess.special.title")}</GlassSectionTitle>
      <FrostCard radius={22} style={styles.special}>
        <GlassChip tone="warning" size="sm" icon={Star} label={t("mess.special.pill", { weekday })} />
        <Text style={[styles.specialTitle, ink.title]} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        {text ? (
          <Text style={[styles.body, ink.muted]} numberOfLines={3} maxFontSizeMultiplier={1.4}>
            {text}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <CalendarClock size={15} color={c.inkSecondary} strokeWidth={2} />
          <Text style={[styles.meta, ink.muted, styles.flex]} maxFontSizeMultiplier={1.3}>
            {[label(menu.meal), date, time].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </FrostCard>
    </View>
  );
}

// ─── Timings ────────────────────────────────────────────────────────────────

function TimingRow({ meal, time }: { meal: string; time: string }) {
  const ink = useGlassInk();
  const label = useMealLabel();
  const glyph = useMealGlyph()(meal);
  const Icon = glyph.icon;
  const name = label(meal);
  return (
    <View style={styles.timingRow} accessible accessibilityLabel={`${name}, ${time}`}>
      <Icon size={22} color={glyph.color} strokeWidth={1.9} />
      <Text style={[styles.timingName, ink.body, styles.flex]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {name}
      </Text>
      <Text style={[styles.timingTime, ink.muted]} maxFontSizeMultiplier={1.3}>
        {time}
      </Text>
    </View>
  );
}

export function MealTimingsCard({
  schedule,
  isLoading,
  isError,
  onRetry,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const ink = useGlassInk();

  let body: ReactNode;
  if (isLoading) {
    body = <SkeletonText lines={4} />;
  } else if (isError) {
    body = <InlineError label={t("mess.timings.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <Text style={[styles.body, ink.muted]} maxFontSizeMultiplier={1.4}>
        {t("mess.timings.empty")}
      </Text>
    );
  } else {
    body = (
      <View>
        {schedule.map(({ menu }, i) => (
          <Fragment key={menu.id}>
            {i > 0 ? <GlassDivider /> : null}
            <TimingRow meal={menu.meal} time={formatServeTime(menu.serve_time, APP_LOCALE) ?? t("mess.timeNotSet")} />
          </Fragment>
        ))}
      </View>
    );
  }

  return (
    <FrostCard radius={22} style={styles.timings}>
      <GlassCardTitle title={t("mess.timings.title")} hint={t("mess.timings.hint")} />
      {body}
    </FrostCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  medium: { fontWeight: "500" },
  section: { gap: 12 },
  listCard: { overflow: "hidden" },
  loading: { gap: 12, padding: 16 },
  inset: { marginLeft: 72 },

  mealRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  mealHead: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  chipLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8, rowGap: 4 },
  mealName: { fontSize: 13.6, lineHeight: 17.6 },
  body: { fontSize: 12.4, lineHeight: 16.8 },
  meta: { fontSize: 11.6, lineHeight: 15.2 },
  rateRow: { flexDirection: "row", marginTop: 2 },

  special: { gap: 8, padding: 16 },
  specialTitle: { fontSize: 16, lineHeight: 20.8 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },

  timings: { gap: 10, padding: 16 },
  timingRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 4 },
  timingName: { fontSize: 12.8, lineHeight: 16.8, fontWeight: "500" },
  timingTime: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
});
