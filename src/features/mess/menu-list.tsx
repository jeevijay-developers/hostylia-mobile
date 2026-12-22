/**
 * Mess Week / History lists on frosted cards:
 * - `MenuDayList`: menus grouped by day ("Today", "Tomorrow", weekday) with
 *   one row per meal (well, name · title, serve time, items, optional aside).
 * - `RatingAside`: the student's own rating for a past meal (read-only).
 */
import { CircleMinus, type LucideIcon } from "lucide-react-native";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { EmptyState, FrostCard, GlassChip, GlassDivider, Skeleton, useGlassInk } from "@/design";
import { InlineError, MealWell, RatingChip, ServeTimeLine, useMealLabel } from "@/features/mess/glass-bits";
import { groupByDate, menuItemNames, menuTitle, relativeDay, type MessMenuLike } from "@/features/mess/model";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";

/** The student's own rating for a past meal (History rows). Read-only. */
export function RatingAside({
  rating,
  isLoading,
  isError,
}: {
  rating: number | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  const { t } = useTranslation();
  if (isLoading) return <Skeleton className="h-5 w-14 rounded-full" />;
  // Never claim "Not rated" when the ratings simply failed to load.
  if (isError) return null;
  if (rating === undefined) return <GlassChip size="sm" icon={CircleMinus} label={t("mess.rating.notRated")} />;
  return <RatingChip rating={rating} />;
}

function MenuListRow({ menu, aside }: { menu: MessMenuLike; aside?: ReactNode }) {
  const { t } = useTranslation();
  const ink = useGlassInk();
  const label = useMealLabel();
  const title = menuTitle(menu);
  const items = menuItemNames(menu);
  return (
    <View style={styles.row}>
      <MealWell meal={menu.meal} size={40} />
      <View style={styles.flex}>
        <View style={styles.titleLine}>
          <Text style={[styles.name, ink.title, styles.flex]} maxFontSizeMultiplier={1.3}>
            {label(menu.meal)}
            {title ? <Text style={[ink.muted, styles.regular]}>{` · ${title}`}</Text> : null}
          </Text>
          {aside ? <View style={styles.aside}>{aside}</View> : null}
        </View>
        <ServeTimeLine time={menu.serve_time} />
        <Text style={[styles.items, items.length > 0 ? ink.body : ink.muted]} maxFontSizeMultiplier={1.4}>
          {items.length > 0 ? items.join(", ") : t("mess.itemsNotListed")}
        </Text>
      </View>
    </View>
  );
}

export function MenuDayList({
  menus,
  today,
  isLoading,
  isError,
  onRetry,
  emptyIcon,
  emptyTitle,
  emptyBody,
  renderAside,
}: {
  /** Already sorted in the order the days should appear. */
  menus: ReadonlyArray<MessMenuLike>;
  today: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyBody?: string;
  renderAside?: (menu: MessMenuLike) => ReactNode;
}) {
  const { t } = useTranslation();
  const ink = useGlassInk();

  if (isLoading) {
    return (
      <View style={styles.loading} accessibilityLabel={t("common.loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-full rounded-card" />
        ))}
      </View>
    );
  }
  if (isError) {
    return (
      <FrostCard radius={22}>
        <InlineError label={t("mess.list.loadError")} onRetry={onRetry} />
      </FrostCard>
    );
  }
  const groups = groupByDate(menus);
  if (groups.length === 0) {
    return (
      <FrostCard radius={22}>
        <EmptyState icon={emptyIcon} tone="brand" title={emptyTitle} description={emptyBody} isCompact />
      </FrostCard>
    );
  }
  return (
    <View style={styles.groups}>
      {groups.map((g) => {
        const rel = relativeDay(g.date, today);
        const heading = rel ? t(`mess.day.${rel}`) : formatInProperty(g.date, null, { weekday: "long" }, APP_LOCALE);
        const date = formatInProperty(g.date, null, { weekday: "short", day: "numeric", month: "short" }, APP_LOCALE);
        return (
          <View key={g.date} style={styles.group}>
            <View style={styles.dayHeading} accessible accessibilityRole="header" accessibilityLabel={`${heading}, ${date}`}>
              <Text style={[styles.day, ink.title]} maxFontSizeMultiplier={1.3}>
                {heading}
              </Text>
              <Text style={[styles.date, ink.muted]} maxFontSizeMultiplier={1.3}>
                {date}
              </Text>
            </View>
            <FrostCard radius={22} style={styles.card}>
              {g.menus.map((m, i) => (
                <Fragment key={m.id}>
                  {i > 0 ? <GlassDivider style={styles.inset} /> : null}
                  <MenuListRow menu={m} aside={renderAside?.(m)} />
                </Fragment>
              ))}
            </FrostCard>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  regular: { fontWeight: "400" },
  loading: { gap: 12 },
  groups: { gap: 20 },
  group: { gap: 10 },
  dayHeading: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 4 },
  day: { fontSize: 15.2, lineHeight: 20 },
  date: { fontSize: 11.6, lineHeight: 15.2 },
  card: { overflow: "hidden" },
  inset: { marginLeft: 68 },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  titleLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  name: { fontSize: 12.8, lineHeight: 16.8 },
  aside: { flexShrink: 0 },
  items: { fontSize: 12, lineHeight: 16, marginTop: 2 },
});
