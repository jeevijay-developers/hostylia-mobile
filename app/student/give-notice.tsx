/**
 * Give notice / move-out notice (Phase 2; web GiveNoticeAction +
 * GiveNoticeDialog + MoveOutNoticeStatusCard on student Home), pushed above
 * the tabs: `/student/give-notice`. Reached from the Profile & Settings
 * sheet, the Home notice card and MOVE_OUT_NOTICE_SUBMITTED notifications.
 *
 * - ACTIVE stay: the rules (notice period, lock-in, earliest date) and
 *   "Give notice" → form sheet → confirm → `give_notice` RPC (submitted
 *   once; the RPC re-checks ownership, status and the earliest date).
 * - NOTICE_GIVEN / MOVE_OUT_INSPECTION: the submitted notice and what
 *   happens next. No withdraw: web has none and the database allows none.
 * - Booking not finished (PENDING_AGREEMENT / PENDING_PAYMENT) or no open
 *   stay: explains why notice cannot be given.
 * - Not KYC-gated (web shows this on Home). The allocation read needs
 *   `student_profile_view` (RLS "allocations student read").
 */
import { CalendarClock, CircleAlert, DoorOpen, EyeOff, Hourglass, Info, Lock, UserRoundX } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { AmbientGround, Banner, Button, Card, EmptyState, IconWell, Reveal, Screen, SkeletonCard, Text } from "@/design";
import { fullDate, GiveNoticeSheet, NoticeStatusCard, stayStage } from "@/features/move-out/components";
import { useMyMoveOutNotice } from "@/features/move-out/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { APP_LOCALE } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { useStudentSelf } from "@/lib/student-queries";
import { earliestMoveOutDate } from "@/schemas/move-out";

function Rule({ icon, label, value }: { icon: typeof Lock; label: string; value: string }) {
  return (
    <View className="flex-row items-center gap-3" accessible accessibilityLabel={`${label}: ${value}`}>
      <IconWell icon={icon} tone="neutral" />
      <View className="min-w-0 flex-1">
        <Text variant="footnote" color="muted">
          {label}
        </Text>
        <Text variant="subhead" className="font-medium">
          {value}
        </Text>
      </View>
    </View>
  );
}

function StudentGiveNoticeScreen() {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const canView = useShellWorkspace().permissions.can("profile_view");
  const student = useStudentSelf();
  const studentId = canView ? (student.data?.id ?? null) : null;
  const { today, tz } = usePropertyToday(student.data?.property_id);
  const q = useMyMoveOutNotice(studentId);
  const [isFormOpen, setFormOpen] = useState(false);

  const onRefresh = () => {
    void student.refetch();
    void q.refetch();
  };

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("moveOut.noAccessTitle")} description={t("moveOut.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (student.isLoading || q.isLoading) {
    return (
      <Screen contentClassName="gap-4">
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={2} />
        </View>
      </Screen>
    );
  }

  if ((student.isError && !student.data) || (q.isError && q.data === undefined)) {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={onRefresh}>
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("moveOut.loadError")}
            action={{ label: t("common.retry"), onPress: onRefresh }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (!student.data) {
    return (
      <Screen refreshing={student.isRefetching} onRefresh={onRefresh}>
        <Card>
          <EmptyState icon={UserRoundX} title={t("studentHome.noRecordTitle")} description={t("student.noStudentRecord")} isCompact />
        </Card>
      </Screen>
    );
  }

  const notice = q.data ?? null;

  if (!notice) {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={onRefresh}>
        <Card>
          <EmptyState icon={DoorOpen} title={t("moveOut.noStayTitle")} description={t("moveOut.noStayBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (stayStage(notice.status)) {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={onRefresh} contentClassName="gap-4">
        <Reveal index={0}>
          <NoticeStatusCard notice={notice} timeZone={tz} />
        </Reveal>
      </Screen>
    );
  }

  if (notice.status !== "ACTIVE") {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={onRefresh}>
        <Card>
          <EmptyState icon={Hourglass} title={t("moveOut.notActiveTitle")} description={t("moveOut.notActiveBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  const period = notice.notice_period_days ?? 0;
  const earliest = earliestMoveOutDate(today, period, notice.lock_in_until);
  const isLockedIn = !!notice.lock_in_until && notice.lock_in_until > today;

  return (
    <>
      <Screen refreshing={q.isRefetching} onRefresh={onRefresh} contentClassName="gap-4">
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-start gap-3">
              <IconWell icon={DoorOpen} tone="warning" size={44} />
              <View className="min-w-0 flex-1 gap-1">
                <Text variant="headline">{t("moveOut.introTitle")}</Text>
                <Text variant="subhead" color="muted">
                  {t("moveOut.introBody")}
                </Text>
              </View>
            </View>
            <Button
              label={t("moveOut.give")}
              icon={DoorOpen}
              size="lg"
              variant="danger-soft"
              isFullWidth
              onPress={() => setFormOpen(true)}
            />
          </Card>
        </Reveal>

        <Reveal index={1}>
          <Card className="gap-4">
            <Rule
              icon={CalendarClock}
              label={t("moveOut.rules.period")}
              value={period > 0 ? t("moveOut.rules.periodDays", { count: period }) : t("moveOut.rules.noPeriod")}
            />
            <Rule
              icon={Lock}
              label={t("moveOut.rules.lockIn")}
              value={notice.lock_in_until ? fullDate(notice.lock_in_until, locale) : t("moveOut.rules.noLockIn")}
            />
            <Rule icon={DoorOpen} label={t("moveOut.rules.earliest")} value={fullDate(earliest, locale)} />
          </Card>
        </Reveal>

        {isLockedIn ? (
          <Banner tone="info" icon={Info} description={t("moveOut.lockInNote", { date: fullDate(notice.lock_in_until ?? today, locale) })} />
        ) : null}

        <Text variant="footnote" color="muted" className="px-1">
          {t("moveOut.settlementNote")}
        </Text>
      </Screen>

      <GiveNoticeSheet
        isOpen={isFormOpen}
        onOpenChange={setFormOpen}
        allocationId={notice.id}
        earliest={earliest}
        noticePeriodDays={period}
        lockInUntil={notice.lock_in_until}
      />
    </>
  );
}

export default function StudentGiveNoticeRoute() {
  return (
    <AmbientGround>
      <StudentGiveNoticeScreen />
    </AmbientGround>
  );
}
