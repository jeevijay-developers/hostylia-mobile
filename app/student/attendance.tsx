/**
 * Student attendance (Phase 2; web student.attendance.tsx:
 * MonthlyAttendanceReport + LeaveRequestsPanel + AttendanceHistoryList),
 * pushed above the tabs: `/student/attendance[?month=YYYY-MM]`. Reached from
 * the Profile & Settings sheet and the Home "Attendance & Leave" card.
 *
 * - Month switcher on the PROPERTY's calendar (never past its current month).
 * - Summary from `v_attendance_monthly_summary` (the one source of the %:
 *   Late counts as present, leave / out-pass days are not counted).
 * - Month calendar: every marked day is colour + icon; tap a day to see its
 *   sessions and the warden's reason (Absent / Late / On leave). Legend.
 * - Leave: the newest requests and "Request leave" (web shows the leave
 *   panel on this page), with "See all" to the Leave screen.
 * - Gates (web StudentModuleGuard module="attendance" + KYC): the screen
 *   needs `attendance_view` and verified KYC; RLS `att_student_read` checks
 *   both again. Live while open (`attendance` is in realtime); pull to refresh.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarPlus, CalendarRange, CircleAlert, EyeOff, UserRoundX } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Button,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
} from "@/design";
import {
  AttendanceCalendar,
  AttendanceDayCard,
  AttendanceLegend,
  AttendanceSummaryCard,
  MonthSwitcher,
} from "@/features/attendance/components";
import { groupByDay, isValidMonth, shiftMonth } from "@/features/attendance/model";
import {
  useAttendanceMonthRecords,
  useAttendanceMonthSummary,
  useAttendanceRealtime,
} from "@/features/attendance/queries";
import { LeaveRow } from "@/features/leave/components";
import { useMyLeaveRequests } from "@/features/leave/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

const RECENT_LEAVE = 3;

function StudentAttendanceScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ month?: string }>();
  const canView = useShellWorkspace().permissions.can("attendance_view");

  const student = useStudentSelf();
  const studentId = canView ? (student.data?.id ?? null) : null;
  const { today } = usePropertyToday(student.data?.property_id);
  const maxMonth = today.slice(0, 7);

  const initialMonth = isValidMonth(params.month) && params.month <= maxMonth ? params.month : maxMonth;
  const [month, setMonth] = useState(initialMonth);
  const [selected, setSelected] = useState<string | null>(initialMonth === maxMonth ? today : null);

  const summary = useAttendanceMonthSummary(studentId, month);
  const records = useAttendanceMonthRecords(studentId, month);
  const leave = useMyLeaveRequests(studentId);
  useAttendanceRealtime(studentId);

  const days = groupByDay(records.data ?? []);
  const recentLeave = (leave.data ?? []).slice(0, RECENT_LEAVE);

  const changeMonth = (next: string) => {
    const clamped = next > maxMonth ? maxMonth : next;
    setMonth(clamped);
    setSelected(clamped === maxMonth ? today : null);
  };

  const refreshing = summary.isRefetching || records.isRefetching || leave.isRefetching;
  const onRefresh = () => {
    void student.refetch();
    void summary.refetch();
    void records.refetch();
    void leave.refetch();
  };

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("attendance.noAccessTitle")} description={t("attendance.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (!student.isLoading && !student.data) {
    return (
      <Screen refreshing={student.isRefetching} onRefresh={() => void student.refetch()}>
        <Card>
          <EmptyState
            icon={student.isError ? CircleAlert : UserRoundX}
            tone={student.isError ? "danger" : "neutral"}
            title={student.isError ? t("attendance.loadError") : t("studentHome.noRecordTitle")}
            description={student.isError ? undefined : t("student.noStudentRecord")}
            action={student.isError ? { label: t("common.retry"), onPress: () => void student.refetch() } : undefined}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const isLoading = student.isLoading || records.isLoading;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh} contentClassName="gap-4">
      <Reveal index={0}>
        <MonthSwitcher month={month} maxMonth={maxMonth} onChange={changeMonth} shift={shiftMonth} />
      </Reveal>

      <Reveal index={1}>
        <AttendanceSummaryCard
          summary={summary.data}
          isLoading={student.isLoading || summary.isLoading}
          isError={summary.isError && summary.data === undefined}
          onRetry={() => void summary.refetch()}
        />
      </Reveal>

      <Reveal index={2}>
        <View className="gap-3">
          <SectionHeader title={t("attendance.calendar.title")} subtitle={t("attendance.calendar.hint")} />
          {records.isError && records.data === undefined ? (
            <Card>
              <EmptyState
                icon={CircleAlert}
                tone="danger"
                title={t("attendance.loadError")}
                action={{ label: t("common.retry"), onPress: () => void records.refetch() }}
                isCompact
              />
            </Card>
          ) : (
            <AttendanceCalendar
              month={month}
              days={days}
              today={today}
              selected={selected}
              onSelect={setSelected}
              isLoading={isLoading}
            />
          )}
          <AttendanceLegend />
        </View>
      </Reveal>

      {selected && !isLoading && !records.isError ? (
        <AttendanceDayCard date={selected} day={days.get(selected)} today={today} />
      ) : null}

      {!isLoading && !records.isError && days.size === 0 ? (
        <Text variant="footnote" color="muted" className="text-center">
          {t("attendance.emptyMonth")}
        </Text>
      ) : null}

      <View className="gap-3">
        <SectionHeader
          title={t("attendance.leave.title")}
          actionLabel={t("attendance.leave.seeAll")}
          onAction={() => router.push(studentStack.leave)}
          actionAccessibilityLabel={t("attendance.leave.seeAllA11y")}
        />
        <Card padded={false}>
          {leave.isLoading ? (
            <View accessibilityLabel={t("common.loading")}>
              <SkeletonListRow />
            </View>
          ) : leave.isError && leave.data === undefined ? (
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("leave.loadError")}
              action={{ label: t("common.retry"), onPress: () => void leave.refetch() }}
              isCompact
            />
          ) : recentLeave.length === 0 ? (
            <EmptyState icon={CalendarRange} title={t("leave.emptyTitle")} description={t("leave.emptyBody")} isCompact />
          ) : (
            recentLeave.map((row, i) => (
              <View key={row.id}>
                {i > 0 ? <ListSeparator /> : null}
                <LeaveRow
                  row={row}
                  onPress={() => router.push({ pathname: studentStack.leaveDetail, params: { id: row.id } })}
                />
              </View>
            ))
          )}
        </Card>
        <Button
          label={t("leave.request")}
          icon={CalendarPlus}
          variant="secondary"
          isFullWidth
          onPress={() => router.push({ pathname: studentStack.leave, params: { new: "1" } })}
        />
      </View>
    </Screen>
  );
}

export default function StudentAttendanceRoute() {
  return (
    <AmbientGround>
      <StudentKycGate>
        <StudentAttendanceScreen />
      </StudentKycGate>
    </AmbientGround>
  );
}
