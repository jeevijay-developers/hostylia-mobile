/**
 * Parent Attendance tab (Phase 5 step 3; web /parent/attendance =
 * ParentAttendanceScreen: month picker, summary hero, day history, gate
 * activity), for the SELECTED linked child only.
 *
 * Sections are gated independently, exactly as on web:
 * - Attendance (`can_view_attendance`; RLS `att_parent_read`, and the
 *   security_invoker view `v_attendance_monthly_summary`): month switcher on
 *   the HOSTEL's calendar (never past its current month), summary (the %
 *   comes from the view: Late counts as present, leave / out-pass days are
 *   not counted), month calendar (Present / Late / Absent / On leave / Out on
 *   pass / Not marked, each colour + icon, legend), and the selected day's
 *   sessions with the warden's reason, and "Share <month> as a spreadsheet"
 *   (web ExportButton: the month's daily records as CSV through the share
 *   sheet). Otherwise a "not shared" card.
 * - Gate activity (`can_view_gate_events`; RLS `ge_parent_read`): the
 *   selected day's movements (left / came back, late flag) under the day
 *   card, and the latest 30 scans grouped by hostel day (web: 5 collapsed).
 *   Otherwise omitted (web too).
 * - Neither flag: the "not shared with you" state.
 *
 * Live: `attendance` and this child's `gate_events` / `gate_passes` are in
 * the realtime publication; pull to refresh re-resolves the linked children
 * too. `?month=YYYY-MM` opens that month. Leave requests (B15) link from
 * here once the backend is live.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarOff, CircleAlert, DoorOpen, FileSpreadsheet, Lock, RefreshCw, Share2 } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import Animated from "react-native-reanimated";

import {
  ActivityTimeline,
  Button,
  Card,
  EmptyState,
  fadeIn,
  haptics,
  IconWell,
  layoutTransition,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  Skeleton,
  Text,
  useNotify,
} from "@/design";
import {
  AttendanceCalendar,
  AttendanceDayCard,
  AttendanceLegend,
  AttendanceSummaryCard,
  monthLabel,
  MonthSwitcher,
} from "@/features/attendance/components";
import { groupByDay, isValidMonth, shiftMonth } from "@/features/attendance/model";
import {
  useAttendanceMonthRecords,
  useAttendanceMonthSummary,
  useAttendanceRealtime,
} from "@/features/attendance/queries";
import { useMyGatePasses } from "@/features/gate-pass/queries";
import { exportChildAttendanceCsv } from "@/features/parent/attendance-export";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import { firstNameOf } from "@/features/parent/format";
import { eventsOnDay } from "@/features/parent/gate-activity";
import { GateActivitySection, useGateEventPresenter } from "@/features/parent/GateActivitySection";
import { isGateEventsQueryKey } from "@/features/parent/keys";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useChildGateEventsInMonth, useChildGateRealtime } from "@/features/parent/queries";
import type { ParentScope } from "@/features/parent/scope";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { CsvShareError } from "@/lib/csv";
import { APP_LOCALE } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Gate activity rows before "Show all" (web GateActivityList INITIAL_VISIBLE). */
const ACTIVITY_COLLAPSED = 5;

function DayMovementsCard({
  tenantId,
  studentId,
  month,
  day,
  tz,
  passNumbers,
  onOpenPass,
}: {
  tenantId: string;
  studentId: string;
  month: string;
  day: string;
  tz: string;
  passNumbers: ReadonlyMap<string, string>;
  onOpenPass: (passId: string) => void;
}) {
  const { t } = useTranslation();
  const q = useChildGateEventsInMonth(tenantId, studentId, month, tz);
  const present = useGateEventPresenter(tz, passNumbers);
  const events = useMemo(() => eventsOnDay(q.data ?? [], day, tz), [q.data, day, tz]);

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-3">
        <IconWell icon={DoorOpen} tone="info" size={32} />
        <Text variant="headline" className="min-w-0 flex-1" accessibilityRole="header">
          {t("parentAttendance.movements.title")}
        </Text>
      </View>
      {q.isLoading ? (
        <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-32" />
        </View>
      ) : q.isError && q.data === undefined ? (
        <View className="gap-1">
          <Text variant="subhead" color="muted">
            {t("parentAttendance.movements.error")}
          </Text>
          <Button
            label={t("common.retry")}
            icon={RefreshCw}
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={() => void q.refetch()}
          />
        </View>
      ) : events.length === 0 ? (
        <Text variant="subhead" color="muted">
          {t("parentAttendance.movements.none")}
        </Text>
      ) : (
        <ActivityTimeline
          groups={[
            {
              key: day,
              label: t("parentAttendance.movements.count", { count: events.length }),
              events: events.map((e) => present(e, onOpenPass)),
            },
          ]}
        />
      )}
    </Card>
  );
}

function ParentAttendance({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useNotify();
  const mutedColor = useCSSColor("mutedForeground");
  const brandColor = useCSSColor("primary");
  const params = useLocalSearchParams<{ month?: string }>();
  const b15 = useBackendCapability("B15");
  const studentId = child.student_id;
  const tenantId = child.tenant_id;
  const firstName = firstNameOf(child.student_name) || child.student_name;
  const canAttendance = child.can_view_attendance;
  const canGate = child.can_view_gate_events;
  const canLeave = canAttendance && b15.status === "available";

  const { tz, today } = usePropertyToday(child.property_id);
  const maxMonth = today.slice(0, 7);
  const initialMonth = isValidMonth(params.month) && params.month <= maxMonth ? params.month : maxMonth;
  const [month, setMonth] = useState(initialMonth);
  const [selected, setSelected] = useState<string | null>(initialMonth === maxMonth ? today : null);

  const summary = useAttendanceMonthSummary(canAttendance ? studentId : null, month);
  const records = useAttendanceMonthRecords(canAttendance ? studentId : null, month);
  useAttendanceRealtime(canAttendance ? studentId : null);
  useChildGateRealtime(canGate ? studentId : null);
  const days = useMemo(() => groupByDay(records.data ?? []), [records.data]);

  // Pass numbers for scans made on a pass (same cached list as the Gate Pass tab).
  const passes = useMyGatePasses(canGate ? studentId : null);
  const passNumbers = useMemo(
    () => new Map((passes.data ?? []).filter((p) => !!p.pass_number).map((p) => [p.id, p.pass_number] as const)),
    [passes.data],
  );
  const openPass = (id: string) => router.push({ pathname: parentStack.gatePassDetail, params: { id } });

  const changeMonth = (next: string) => {
    const clamped = next > maxMonth ? maxMonth : next;
    setMonth(clamped);
    setSelected(clamped === maxMonth ? today : null);
  };

  // ─── Export the month (web ExportButton DAILY_CSV) ─────────────────────────
  const recordCount = records.data?.length ?? 0;
  const monthName = monthLabel(month, locale);
  const canExport = !records.isLoading && !(records.isError && records.data === undefined) && recordCount > 0;
  const exportSubtitle = records.isLoading
    ? t("common.loading")
    : recordCount > 0
      ? t("parentAttendance.export.subtitle", { count: recordCount })
      : t("parentAttendance.export.nothing", { name: firstName });
  const [isExporting, setExporting] = useState(false);
  const exportLock = useRef(false);
  const exportMonth = async () => {
    // Synchronous lock: a double tap opens one share sheet.
    if (exportLock.current) return;
    exportLock.current = true;
    setExporting(true);
    haptics.selection();
    try {
      const res = await exportChildAttendanceCsv({
        records: records.data ?? [],
        month,
        fileTag: child.admission_number,
        dialogTitle: t("parentAttendance.export.dialogTitle", { name: firstName, month: monthName }),
        locale,
        t,
      });
      if (res.kind === "empty") notify.info(t("parentAttendance.export.nothing", { name: firstName }));
    } catch (e) {
      notify.error(
        t("parentAttendance.export.failed"),
        e instanceof CsvShareError && e.reason === "unavailable" ? t("parentAttendance.export.unavailable") : undefined,
      );
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  };

  const refreshing = scope.isRefetching || summary.isRefetching || records.isRefetching;
  const onRefresh = () => {
    scope.refetch();
    if (canAttendance) {
      void summary.refetch();
      void records.refetch();
    }
    if (canGate) {
      void passes.refetch();
      void qc.invalidateQueries({
        predicate: (q) => isGateEventsQueryKey(q.queryKey) && q.queryKey[1] === studentId,
      });
    }
  };

  if (!canAttendance && !canGate) return <ParentNotSharedScreen child={child} scope={scope} />;

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Reveal index={0}>
        <ChildContextBar child={child} scope={scope} />
      </Reveal>

      {canAttendance ? (
        <>
          <Reveal index={1}>
            <View className="gap-3">
              <MonthSwitcher month={month} maxMonth={maxMonth} onChange={changeMonth} shift={shiftMonth} />
              <AttendanceSummaryCard
                summary={summary.data}
                isLoading={summary.isLoading}
                isError={summary.isError && summary.data === undefined}
                onRetry={() => void summary.refetch()}
              />
            </View>
          </Reveal>

          <Reveal index={2}>
            <View className="gap-3">
              <SectionHeader title={t("attendance.calendar.title")} subtitle={t("parentAttendance.calendarHint")} />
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
                  isLoading={records.isLoading}
                />
              )}
              <AttendanceLegend />
              {!records.isLoading && !records.isError && days.size === 0 ? (
                <Text variant="footnote" color="muted" className="px-1">
                  {t("parentAttendance.emptyMonth", { name: firstName })}
                </Text>
              ) : null}
            </View>
          </Reveal>

          {selected && !records.isLoading && !(records.isError && records.data === undefined) ? (
            <Animated.View key={selected} entering={fadeIn} layout={layoutTransition}>
              <View className="gap-3">
                <AttendanceDayCard date={selected} day={days.get(selected)} today={today} />
                {/* Today's scans are already in Gate activity below: one list per scan. */}
                {canGate && selected < today ? (
                  <DayMovementsCard
                    tenantId={tenantId}
                    studentId={studentId}
                    month={month}
                    day={selected}
                    tz={tz}
                    passNumbers={passNumbers}
                    onOpenPass={openPass}
                  />
                ) : null}
              </View>
            </Animated.View>
          ) : null}

          <Reveal index={3}>
            <Card padded={false}>
              <ListRow
                leading={<IconWell icon={FileSpreadsheet} tone="brand" size={36} />}
                title={t("parentAttendance.export.title", { month: monthName })}
                subtitle={exportSubtitle}
                isWrapping
                isDisabled={!canExport || isExporting}
                hasChevron={false}
                trailing={
                  isExporting ? (
                    <ActivityIndicator size="small" color={mutedColor} />
                  ) : (
                    <Share2 size={18} color={canExport ? brandColor : mutedColor} strokeWidth={2} />
                  )
                }
                accessibilityHint={t("parentAttendance.export.hint")}
                onPress={() => void exportMonth()}
              />
              {canLeave ? (
                <>
                  <ListSeparator isInset />
                  <ListRow
                    leading={<IconWell icon={CalendarOff} tone="info" size={36} />}
                    title={t("parentAttendance.leave.title")}
                    subtitle={t("parentAttendance.leave.subtitle", { name: firstName })}
                    onPress={() => router.push(parentStack.leave)}
                  />
                </>
              ) : null}
            </Card>
          </Reveal>
        </>
      ) : (
        <Reveal index={1}>
          <Card>
            <EmptyState
              icon={Lock}
              title={t("parentAttendance.notShared.title")}
              description={t("parentAttendance.notShared.body", { name: firstName })}
              isCompact
            />
          </Card>
        </Reveal>
      )}

      {canGate ? (
        <Reveal index={4}>
          <GateActivitySection
            tenantId={tenantId}
            studentId={studentId}
            firstName={firstName}
            timeZone={tz}
            todayKey={today}
            collapsedCount={ACTIVITY_COLLAPSED}
            passNumbers={passNumbers}
            onOpenPass={openPass}
          />
        </Reveal>
      ) : null}
    </Screen>
  );
}

export default function ParentAttendanceScreen() {
  return (
    <ParentScopeGate>
      {(child, scope) => <ParentAttendance key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
