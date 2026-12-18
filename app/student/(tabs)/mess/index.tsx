/**
 * Student Mess tab (Phase 2; web student.mess.tsx + StudentMessScreen),
 * Liquid Glass (2026-12, mockup 13): ambient ground, the glass tab header
 * (lockup · bell · avatar; "Mess"), then frosted cards.
 *
 * - Segments (URL state `?view=today|week|history`): Today, Week, History —
 *   web's Today page + its Weekly Menu and Meal History sheets.
 * - Today: hero ("Today's meal / Lunch" + serve time, the meal photo with
 *   its items, served / next on the PROPERTY clock and the meal count),
 *   today's menu (time, items, warden note, Served / Upcoming / Later, your
 *   rating), "How was today's food?" feedback, this week's special, timings.
 * - Feedback follows web exactly: today's meals only, only once served (or
 *   an untimed meal the window allows), one rating per meal, 1–5 stars
 *   (stored 1..5), optional comment ≤ 500. Needs the
 *   `mess` edit permission (web canWrite); RLS `can_student_edit_mess` checks
 *   the permission, ownership and KYC again.
 * - Week: published menus for today … today + 6. History: the last 14 days
 *   with your rating per meal (read-only, as web).
 * - Gates: the tab only exists with `mess_view`; the screen is KYC-gated
 *   (web: every module but Home/Profile/KYC). Web has no meal opt-out / skip,
 *   so there is none here.
 * - No mess table is in realtime: pull to refresh, refetch on focus, and the
 *   minute clock re-evaluates Served / Upcoming and the rating window.
 */
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { CalendarX, CircleAlert, History, UserRoundX, UtensilsCrossed } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  Banner,
  EmptyState,
  FrostCard,
  GlassSkeletonCard,
  GlassScreen,
  Reveal,
  SegmentedControl,
  useGlassInk,
  type GlassScreenProps,
} from "@/design";
import { MealFeedbackCard, RateMealSheet } from "@/features/mess/feedback";
import { MenuDayList, RatingAside } from "@/features/mess/menu-list";
import { MealTimingsCard, TodayMenuCard, WeeklySpecialCard } from "@/features/mess/today-cards";
import { MessTodayHero } from "@/features/mess/today-hero";
import {
  HISTORY_DAYS,
  minutesNowInTimezone,
  rateableMealIds,
  scheduleToday,
  sortHistory,
  weeklySpecial,
  weekViewMenus,
} from "@/features/mess/model";
import {
  useMenuHistory,
  useMyMessFeedback,
  usePropertyClock,
  useRatingsMap,
  useTodayMenus,
  useWeekMenus,
} from "@/features/mess/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { StudentTabHeader } from "@/features/student/StudentTabHeader";
import { propertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

type MessView = "today" | "week" | "history";

function isMessView(v: string | undefined): v is MessView {
  return v === "today" || v === "week" || v === "history";
}

function MessHeader() {
  const { t } = useTranslation();
  return <StudentTabHeader title={t("student.messTitle")} subtitle={t("student.messDesc")} />;
}

/** The glass tab frame with the Mess header. */
function MessShell(props: Omit<GlassScreenProps, "header" | "contentClassName">) {
  return <GlassScreen {...props} header={<MessHeader />} contentClassName="gap-5" />;
}

/** A muted intro line on the ground (Week / History). */
function GroundNote({ children }: { children: string }) {
  const ink = useGlassInk();
  return (
    <Text style={[styles.note, ink.muted]} maxFontSizeMultiplier={1.4}>
      {children}
    </Text>
  );
}

function StudentMessScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string }>();
  const view: MessView = isMessView(params.view) ? params.view : "today";
  const setView = (next: MessView) => router.setParams({ view: next === "today" ? undefined : next });

  const shell = useShellWorkspace().permissions;
  const canView = shell.can("mess_view");
  const permissions = useStudentPermissions();
  // Not before the bag loads: an absent key means "allowed".
  const canWrite = !permissions.isLoading && permissions.can("mess", "edit");
  // The link opens the complaint form (Mess/Food preselected), so it needs complaints edit too.
  const canRaiseComplaint =
    shell.can("complaints_view") && !permissions.isLoading && permissions.can("complaints", "edit");

  const student = useStudentSelf();
  const s = student.data ?? null;
  const propertyId = s?.property_id || null;
  const studentId = canView ? (s?.id ?? null) : null;

  const clock = usePropertyClock(canView ? propertyId : null);
  const { today, nowMinutes } = clock;
  const clockReady = !clock.isLoading;

  const menusQ = useTodayMenus(canView ? propertyId : null, today, clockReady);
  const feedbackQ = useMyMessFeedback(studentId);
  // Web loads the week on the page too (for "This week's special").
  const weekQ = useWeekMenus(canView ? propertyId : null, today, clockReady);
  const historyQ = useMenuHistory(canView ? propertyId : null, today, clockReady && view === "history");

  const ratings = useRatingsMap(feedbackQ.data);
  const schedule = useMemo(() => scheduleToday(menusQ.data ?? [], nowMinutes), [menusQ.data, nowMinutes]);
  const rateable = useMemo(
    () => (canWrite && feedbackQ.data !== undefined ? rateableMealIds(schedule, ratings, nowMinutes) : new Set<string>()),
    [canWrite, feedbackQ.data, schedule, ratings, nowMinutes],
  );
  const weekMenus = useMemo(() => weekViewMenus(weekQ.data ?? [], today), [weekQ.data, today]);
  const special = useMemo(() => weeklySpecial(weekQ.data ?? [], today), [weekQ.data, today]);
  const historyMenus = useMemo(() => sortHistory(historyQ.data ?? []), [historyQ.data]);

  const [rateTarget, setRateTarget] = useState<{ menuId: string; rating: number | null } | null>(null);
  const [isRateOpen, setRateOpen] = useState(false);
  const rateMenu = rateTarget ? (schedule.find((x) => x.menu.id === rateTarget.menuId)?.menu ?? null) : null;
  const openRate = (menuId: string, rating: number | null) => {
    setRateTarget({ menuId, rating });
    setRateOpen(true);
  };

  // Not in realtime: re-read today's menu and ratings when the tab regains focus.
  const { refetch: refetchMenus, isStale: menusStale } = menusQ;
  const { refetch: refetchFeedback, isStale: feedbackStale } = feedbackQ;
  useFocusEffect(
    useCallback(() => {
      if (menusStale) void refetchMenus();
      if (feedbackStale) void refetchFeedback();
    }, [menusStale, feedbackStale, refetchMenus, refetchFeedback]),
  );

  const menusLoading = clock.isLoading || menusQ.isLoading;
  const menusError = !menusLoading && menusQ.isError && menusQ.data === undefined;
  const feedbackError = feedbackQ.isError && feedbackQ.data === undefined;

  const refreshing =
    student.isRefetching || menusQ.isRefetching || feedbackQ.isRefetching || weekQ.isRefetching || historyQ.isRefetching;
  const onRefresh = () => {
    void student.refetch();
    clock.refetchTimezone();
    void menusQ.refetch();
    void feedbackQ.refetch();
    void weekQ.refetch();
    if (view === "history") void historyQ.refetch();
  };

  const viewOptions = [
    { value: "today" as const, label: t("mess.views.today") },
    { value: "week" as const, label: t("mess.views.week") },
    { value: "history" as const, label: t("mess.views.history") },
  ];

  if (!canView) {
    return (
      <MessShell>
        <FrostCard radius={22}>
          <EmptyState icon={UtensilsCrossed} title={t("mess.noAccessTitle")} description={t("mess.noAccessBody")} isCompact />
        </FrostCard>
      </MessShell>
    );
  }

  if (student.isLoading) {
    return (
      <MessShell>
        <GlassSkeletonCard lines={3} />
        <GlassSkeletonCard lines={4} />
      </MessShell>
    );
  }

  if (!s || !propertyId) {
    const isError = student.isError && !s;
    return (
      <MessShell refreshing={student.isRefetching} onRefresh={() => void student.refetch()}>
        <FrostCard radius={22}>
          <EmptyState
            icon={isError ? CircleAlert : UserRoundX}
            tone={isError ? "danger" : "neutral"}
            title={isError ? t("mess.loadError") : s ? t("mess.noHostelTitle") : t("mess.noRecordTitle")}
            description={isError ? undefined : s ? t("mess.noHostelBody") : t("mess.noRecordBody")}
            action={isError ? { label: t("common.retry"), onPress: () => void student.refetch() } : undefined}
            isCompact
          />
        </FrostCard>
      </MessShell>
    );
  }

  return (
    <>
      <MessShell refreshing={refreshing} onRefresh={onRefresh}>
        <Reveal index={1}>
          <SegmentedControl
            options={viewOptions}
            value={view}
            onChange={setView}
            accessibilityLabel={t("mess.views.a11y")}
          />
        </Reveal>

        {view === "today" ? (
          <>
            <Reveal index={2}>
              <MessTodayHero schedule={schedule} isLoading={menusLoading} isError={menusError} />
            </Reveal>

            <Reveal index={3}>
              <TodayMenuCard
                schedule={schedule}
                ratings={ratings}
                rateableIds={rateable}
                isLoading={menusLoading}
                isError={menusError}
                onRetry={() => void menusQ.refetch()}
                onRate={(menuId) => openRate(menuId, null)}
              />
            </Reveal>

            <Reveal index={4}>
              <MealFeedbackCard
                schedule={schedule}
                ratings={ratings}
                nowMinutes={nowMinutes}
                isLoading={menusLoading || feedbackQ.isLoading}
                isError={menusError || feedbackError}
                onRetry={() => {
                  if (menusQ.isError) void menusQ.refetch();
                  if (feedbackQ.isError) void feedbackQ.refetch();
                }}
                canWrite={canWrite}
                isPermissionLoading={permissions.isLoading}
                canRaiseComplaint={canRaiseComplaint}
                onPickRating={(menuId, rating) => openRate(menuId, rating)}
                onRaiseComplaint={() => router.push({ pathname: studentStack.complaintNew, params: { topic: "mess" } })}
              />
            </Reveal>

            {special ? (
              <Reveal index={5}>
                <WeeklySpecialCard menu={special} />
              </Reveal>
            ) : null}

            <Reveal index={6}>
              <MealTimingsCard
                schedule={schedule}
                isLoading={menusLoading}
                isError={menusError}
                onRetry={() => void menusQ.refetch()}
              />
            </Reveal>
          </>
        ) : null}

        {view === "week" ? (
          <View style={styles.list}>
            <GroundNote>{t("mess.week.description")}</GroundNote>
            <MenuDayList
              menus={weekMenus}
              today={today}
              isLoading={clock.isLoading || weekQ.isLoading}
              isError={weekQ.isError && weekQ.data === undefined}
              onRetry={() => void weekQ.refetch()}
              emptyIcon={CalendarX}
              emptyTitle={t("mess.week.empty")}
            />
          </View>
        ) : null}

        {view === "history" ? (
          <View style={styles.list}>
            <GroundNote>{t("mess.history.description", { count: HISTORY_DAYS })}</GroundNote>
            {feedbackError ? (
              <Banner
                tone="danger"
                description={t("mess.history.ratingsError")}
                action={{ label: t("common.retry"), onPress: () => void feedbackQ.refetch() }}
              />
            ) : null}
            <MenuDayList
              menus={historyMenus}
              today={today}
              isLoading={clock.isLoading || historyQ.isLoading}
              isError={historyQ.isError && historyQ.data === undefined}
              onRetry={() => void historyQ.refetch()}
              emptyIcon={History}
              emptyTitle={t("mess.history.empty", { count: HISTORY_DAYS })}
              renderAside={(m) => (
                <RatingAside rating={ratings.get(m.id)} isLoading={feedbackQ.isLoading} isError={feedbackError} />
              )}
            />
          </View>
        ) : null}
      </MessShell>

      <RateMealSheet
        isOpen={isRateOpen}
        onOpenChange={setRateOpen}
        menu={rateMenu}
        initialRating={rateTarget?.rating ?? null}
        student={s}
        isStillRateable={(menuId) => {
          // Re-check on the property clock at send time (the sheet may have been open a while).
          const now = new Date();
          if (propertyToday(clock.tz, now) !== today) return false;
          const minutes = minutesNowInTimezone(clock.tz, now);
          return rateableMealIds(scheduleToday(menusQ.data ?? [], minutes), ratings, minutes).has(menuId);
        }}
      />
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentMessRoute() {
  return (
    <StudentKycGate header={<MessHeader />}>
      <StudentMessScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  note: { fontSize: 15, lineHeight: 20, paddingHorizontal: 4 },
});
