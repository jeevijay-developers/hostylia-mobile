/**
 * Staff Mess planner (web /warden/mess: WardenMessScreen), for the property
 * in scope:
 *
 * - Week strip: Monday–Sunday chips with "n/4 planned", previous / next week,
 *   Today, jump to any date. The default day follows the property's today
 *   (also across midnight) until the user picks one.
 * - The day's numbers (web MessKpiRow): meals planned (of 4), planned this
 *   week (of 28), served (of expected) and the average rating. A failed read
 *   shows "—" with retry, never a made-up 0.
 * - The meal plan: four slots (empty slot → Add), then any OTHER menus. Each
 *   planned card shows status, title, time, notes, items, the headcount and
 *   its feedback; Edit / Delete lock once students rated it.
 * - Sheets: publish / edit menu, feedback (summary + every rating), headcount.
 *
 * Permission: the whole module is web's `mess_menus` StaffModuleGuard (off by
 * default for a warden with an empty bag; admin all true). No mess table is in
 * the realtime publication, so the planner refreshes on focus (30 s stale), on
 * pull and after every write.
 */
import { useFocusEffect } from "expo-router";
import { CalendarCheck, CalendarRange, CircleAlert, Plus, Star, Users } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  appAlert,
  Button,
  Card,
  EmptyState,
  haptics,
  Screen,
  SectionHeader,
  SkeletonCard,
  StatTile,
  useNotify,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { mealVisual } from "@/features/mess/model";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import { EmptyMealSlot, PlannedMealCard } from "./components/MealCards";
import { MenuFormSheet, type MenuFormMode } from "./components/MenuFormSheet";
import { HeadcountSheet, MenuFeedbackSheet } from "./components/MessSheets";
import { MessWeekStrip } from "./components/MessWeekStrip";
import { daySummary, dayPlan, MEAL_SLOTS, messErrorKey, weekStartIso, type MealSlot, type StaffMenu } from "./model";
import { useDeleteMenu } from "./mutations";
import { useActiveStudentCount, useMessWeekCoverage, useStaffMessDay, useStaffMessFeedback } from "./queries";

export function MessScreen({ tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { userId } = useWorkspace();
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const fmt = useFormatters();
  const canManage = permissions.can("mess_menus");
  const scope = { tenantId, propertyId };
  const writeScope = { tenantId, propertyId, userId };

  // null = follow the property's today (the zone loads late; midnight rolls it).
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const date = pickedDate ?? day.today;
  const isReady = day.isReady && canManage;

  const menusQ = useStaffMessDay(scope, date, isReady);
  const coverageQ = useMessWeekCoverage(scope, weekStartIso(date), isReady);
  const menus = menusQ.data;
  const menuIds = useMemo(() => (menus ?? []).map((m) => m.id), [menus]);
  const feedbackQ = useStaffMessFeedback(scope, date, menuIds, isReady && menus !== undefined);
  const studentsQ = useActiveStudentCount(scope, isReady);
  const activeStudentCount = studentsQ.data ?? 0;

  const [form, setForm] = useState<{ key: number; mode: MenuFormMode } | null>(null);
  const [feedbackMenu, setFeedbackMenu] = useState<StaffMenu | null>(null);
  const [headcountMenu, setHeadcountMenu] = useState<StaffMenu | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const deleteMenu = useDeleteMenu();

  // Coming back to the planner shows ratings / edits made elsewhere (no realtime on mess tables).
  const queriesRef = useRef({ menusQ, coverageQ, feedbackQ });
  queriesRef.current = { menusQ, coverageQ, feedbackQ };
  useFocusEffect(
    useCallback(() => {
      const q = queriesRef.current;
      if (q.menusQ.isStale) void q.menusQ.refetch();
      if (q.coverageQ.isStale) void q.coverageQ.refetch();
      if (q.feedbackQ.isStale) void q.feedbackQ.refetch();
    }, []),
  );

  if (!propertyId) return <StaffNoProperty />;

  const feedback = feedbackQ.data ?? [];
  const feedbackFor = (menuId: string) => feedback.filter((f) => f.mess_menu_id === menuId);
  const takenMeals = new Set((menus ?? []).map((m) => m.meal));
  const nextFreeMeal = MEAL_SLOTS.find((m) => !takenMeals.has(m));
  const summary = daySummary(menus, coverageQ.isError ? undefined : coverageQ.data, feedbackQ.data);
  const menusFailed = !menusQ.isLoading && (menusQ.isError || !menus);

  const openCreate = (meal: MealSlot) => {
    setForm({ key: Date.now(), mode: { kind: "create", date, meal, takenMeals } });
  };
  const openEdit = (menu: StaffMenu) => {
    setForm({ key: Date.now(), mode: { kind: "edit", menu } });
  };

  const confirmDelete = (menu: StaffMenu) => {
    const meal = t(`mess.meal.${mealVisual(menu.meal).key}`);
    haptics.warning();
    appAlert(t("staffMess.delete.title", { meal }), t("staffMess.delete.body"), [
      { text: t("staffMess.delete.keep"), style: "cancel" },
      {
        text: t("staffMess.delete.confirm"),
        style: "destructive",
        onPress: () =>
          deleteMenu.mutate(menu.id, {
            onSuccess: () => notify.success(t("staffMess.delete.done")),
            onError: (e) => notify.error(t(messErrorKey(e, "staffMess.errors.deleteFailed"))),
          }),
      },
    ]);
  };

  const refresh = () => {
    setPullRefreshing(true);
    void Promise.all([menusQ.refetch(), coverageQ.refetch(), feedbackQ.refetch(), studentsQ.refetch()]).finally(() =>
      setPullRefreshing(false),
    );
  };

  const tile = (opts: {
    key: string;
    icon: typeof CalendarCheck;
    label: string;
    value: string | null;
    caption: string;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    tone: "brand" | "info" | "success" | "warning";
  }) => (
    <StatTile
      key={opts.key}
      className="flex-1"
      icon={opts.icon}
      tone={opts.tone}
      label={opts.label}
      value={opts.isError ? "—" : opts.value}
      isLoading={opts.isLoading}
      caption={opts.isError ? t("staffMess.kpi.retry") : opts.caption}
      onPress={opts.isError ? opts.onRetry : undefined}
      accessibilityHint={opts.isError ? t("staffMess.kpi.retryHint") : undefined}
    />
  );

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={refresh}>
      <MessWeekStrip
        value={date}
        today={day.today}
        onChange={(d) => setPickedDate(d === day.today ? null : d)}
        coverage={coverageQ.isError ? undefined : coverageQ.data}
      />

      <View className="gap-3">
        <View className="flex-row gap-3">
          {tile({
            key: "planned",
            icon: CalendarCheck,
            tone: "brand",
            label: t("staffMess.kpi.planned"),
            value: t("staffMess.kpi.ofTotal", { count: summary.planned, total: MEAL_SLOTS.length }),
            caption: t("staffMess.kpi.plannedCaption"),
            isLoading: menusQ.isLoading,
            isError: menusFailed,
            onRetry: () => void menusQ.refetch(),
          })}
          {tile({
            key: "week",
            icon: CalendarRange,
            tone: "info",
            label: t("staffMess.kpi.week"),
            value: t("staffMess.kpi.ofTotal", { count: summary.weekPlanned, total: MEAL_SLOTS.length * 7 }),
            caption: t("staffMess.kpi.weekCaption"),
            isLoading: coverageQ.isLoading,
            isError: coverageQ.isError,
            onRetry: () => void coverageQ.refetch(),
          })}
        </View>
        <View className="flex-row gap-3">
          {tile({
            key: "served",
            icon: Users,
            tone: "success",
            label: t("staffMess.kpi.served"),
            value: summary.hasServed ? fmt.count(summary.served) : "—",
            caption: summary.hasServed
              ? summary.expected > 0
                ? t("staffMess.kpi.servedOf", { expected: fmt.count(summary.expected) })
                : t("staffMess.kpi.servedRecorded")
              : t("staffMess.kpi.servedNone"),
            isLoading: menusQ.isLoading,
            isError: menusFailed,
            onRetry: () => void menusQ.refetch(),
          })}
          {tile({
            key: "rating",
            icon: Star,
            tone: "warning",
            label: t("staffMess.kpi.rating"),
            value: summary.average ? t("staffMess.kpi.ratingValue", { avg: summary.average }) : "—",
            caption: summary.average ? t("staffMess.kpi.ratings", { count: summary.ratings }) : t("staffMess.kpi.noRatings"),
            isLoading: menusQ.isLoading || feedbackQ.isLoading,
            isError: feedbackQ.isError,
            onRetry: () => void feedbackQ.refetch(),
          })}
        </View>
      </View>

      <View className="gap-3">
        <View className="flex-row items-center gap-3">
          <SectionHeader className="flex-1" title={t("staffMess.plan.title")} subtitle={fmt.weekdayDayMonth(`${date}T12:00:00Z`)} />
          {canManage ? (
            <Button
              label={t("staffMess.plan.publish")}
              icon={Plus}
              size="sm"
              haptic="selection"
              isDisabled={!menus || !nextFreeMeal}
              accessibilityHint={menus && !nextFreeMeal ? t("staffMess.plan.allPlanned") : undefined}
              onPress={() => {
                if (nextFreeMeal) openCreate(nextFreeMeal);
              }}
            />
          ) : null}
        </View>

        {menusQ.isLoading || !day.isReady ? (
          <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
            {MEAL_SLOTS.map((m) => (
              <SkeletonCard key={m} lines={3} />
            ))}
          </View>
        ) : menusQ.isError || !menus ? (
          <Card padded={false}>
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("staffMess.plan.error")}
              action={{ label: t("common.retry"), onPress: () => void menusQ.refetch() }}
              isCompact
            />
          </Card>
        ) : (
          dayPlan(menus).map((row) =>
            row.kind === "empty" ? (
              <EmptyMealSlot key={row.key} meal={row.meal} canManage={canManage} onAdd={() => openCreate(row.meal)} />
            ) : (
              <PlannedMealCard
                key={row.key}
                menu={row.menu}
                feedback={feedbackFor(row.menu.id)}
                isFeedbackLoading={feedbackQ.isLoading}
                isFeedbackError={feedbackQ.isError}
                onRetryFeedback={() => void feedbackQ.refetch()}
                activeStudentCount={activeStudentCount}
                canManage={canManage}
                onOpenFeedback={() => setFeedbackMenu(row.menu)}
                onOpenHeadcount={() => setHeadcountMenu(row.menu)}
                onEdit={() => openEdit(row.menu)}
                onDelete={() => confirmDelete(row.menu)}
              />
            ),
          )
        )}
      </View>

      {form ? (
        <MenuFormSheet
          key={form.key}
          isOpen
          onOpenChange={(open) => {
            if (!open) setForm(null);
          }}
          mode={form.mode}
          scope={writeScope}
        />
      ) : null}
      <MenuFeedbackSheet
        menu={feedbackMenu}
        feedback={feedbackMenu ? feedbackFor(feedbackMenu.id) : []}
        isLoading={feedbackQ.isLoading}
        isError={feedbackQ.isError}
        onRetry={() => void feedbackQ.refetch()}
        tz={day.tz}
        onClose={() => setFeedbackMenu(null)}
      />
      {headcountMenu ? (
        <HeadcountSheet
          key={headcountMenu.id}
          menu={headcountMenu}
          activeStudentCount={activeStudentCount}
          scope={writeScope}
          onClose={() => setHeadcountMenu(null)}
        />
      ) : null}
    </Screen>
  );
}
