/**
 * Student leave requests (Phase 2; web LeaveRequestsPanel on
 * student.attendance.tsx), pushed above the tabs: `/student/leave[?new=1]`.
 * Reached from the Profile & Settings sheet, the Attendance screen, the Home
 * "Attendance & Leave" card and LEAVE_REQUEST_* notifications (with no id).
 *
 * - "Request leave" opens the form sheet (native date pickers, reason,
 *   remarks; `request_leave` RPC). Only a student whose stay is ACTIVE or
 *   NOTICE_GIVEN can request (the RPC's rule); otherwise a note says why.
 * - Approved leave covering today is pointed out.
 * - Status filter with counts (All / Pending / Approved / Rejected), newest
 *   50 (web limit), each row opens the detail with its timeline.
 * - No cancel: web has none and the database allows none.
 * - Gates: web shows this on the attendance page, so `attendance_view` and
 *   verified KYC, like Attendance. Pull to refresh; decisions arrive as
 *   notifications, whose realtime handler refreshes this list.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Briefcase, CalendarPlus, CalendarRange, CircleAlert, EyeOff, Info, UserRoundX } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SegmentedControl,
  SkeletonListRow,
  Text,
} from "@/design";
import { formatLeaveRange, LeaveRequestSheet, LeaveRow } from "@/features/leave/components";
import {
  currentApprovedLeave,
  filterLeave,
  LEAVE_LIMIT,
  leaveCounts,
  type LeaveFilter,
} from "@/features/leave/model";
import { useMyLeaveRequests } from "@/features/leave/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { APP_LOCALE } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

/** `request_leave`: student and allocation must be ACTIVE or NOTICE_GIVEN. */
const LEAVE_STAY_STATUSES = new Set(["ACTIVE", "NOTICE_GIVEN"]);

function StudentLeaveScreen() {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
  const canView = useShellWorkspace().permissions.can("attendance_view");

  const student = useStudentSelf();
  const s = student.data;
  const studentId = canView ? (s?.id ?? null) : null;
  const { today } = usePropertyToday(s?.property_id);
  const q = useMyLeaveRequests(studentId);
  const [filter, setFilter] = useState<LeaveFilter>("all");
  const [isFormOpen, setFormOpen] = useState(false);

  const rows = q.data ?? [];
  const counts = useMemo(() => leaveCounts(rows), [rows]);
  const filtered = useMemo(() => filterLeave(rows, filter), [rows, filter]);
  const onLeaveNow = currentApprovedLeave(rows, today);
  const hasActiveStay =
    !!s && LEAVE_STAY_STATUSES.has(s.status) && !!s.allocation && LEAVE_STAY_STATUSES.has(s.allocation.status);

  // `?new=1` (Home / Attendance "Request leave") opens the form once the stay is known.
  const wantsForm = params.new === "1";
  useEffect(() => {
    if (wantsForm && hasActiveStay) setFormOpen(true);
  }, [wantsForm, hasActiveStay]);

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("leave.noAccessTitle")} description={t("leave.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (!student.isLoading && !s) {
    return (
      <Screen refreshing={student.isRefetching} onRefresh={() => void student.refetch()}>
        <Card>
          <EmptyState
            icon={student.isError ? CircleAlert : UserRoundX}
            tone={student.isError ? "danger" : "neutral"}
            title={student.isError ? t("leave.loadError") : t("studentHome.noRecordTitle")}
            description={student.isError ? undefined : t("student.noStudentRecord")}
            action={student.isError ? { label: t("common.retry"), onPress: () => void student.refetch() } : undefined}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const filterOptions = (["all", "pending", "approved", "rejected"] as const).map((value) => ({
    value,
    label: t(`leave.filters.${value}`, { count: counts[value] }),
  }));

  return (
    <>
      <Screen
        refreshing={q.isRefetching || student.isRefetching}
        onRefresh={() => {
          void student.refetch();
          void q.refetch();
        }}
        contentClassName="gap-4"
      >
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-start gap-3">
              <IconWell icon={CalendarRange} tone="info" size={44} />
              <View className="min-w-0 flex-1 gap-1">
                <Text variant="headline">{t("leave.introTitle")}</Text>
                <Text variant="subhead" color="muted">
                  {t("leave.introBody")}
                </Text>
              </View>
            </View>
            {student.isLoading ? (
              <Button label={t("leave.request")} icon={CalendarPlus} size="lg" isFullWidth isLoading />
            ) : hasActiveStay ? (
              <Button
                label={t("leave.request")}
                icon={CalendarPlus}
                size="lg"
                isFullWidth
                onPress={() => setFormOpen(true)}
              />
            ) : (
              <Banner tone="info" icon={Info} description={t("leave.noActiveStay")} />
            )}
          </Card>
        </Reveal>

        {onLeaveNow ? (
          <Banner
            tone="info"
            icon={Briefcase}
            title={t("leave.onLeaveNowTitle")}
            description={t("leave.onLeaveNowBody", {
              range: formatLeaveRange(onLeaveNow.start_date, onLeaveNow.end_date, locale),
            })}
            onPress={() => router.push({ pathname: studentStack.leaveDetail, params: { id: onLeaveNow.id } })}
          />
        ) : null}

        <View className="gap-3">
          <SectionHeader title={t("leave.mine")} />
          {rows.length > 0 ? (
            <SegmentedControl
              options={filterOptions}
              value={filter}
              onChange={setFilter}
              accessibilityLabel={t("leave.filters.label")}
            />
          ) : null}
          {q.isLoading || student.isLoading ? (
            <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
              <SkeletonListRow />
              <SkeletonListRow />
            </Card>
          ) : q.isError && q.data === undefined ? (
            <Card>
              <EmptyState
                icon={CircleAlert}
                tone="danger"
                title={t("leave.loadError")}
                action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
                isCompact
              />
            </Card>
          ) : rows.length === 0 ? (
            <Card>
              <EmptyState icon={CalendarRange} title={t("leave.emptyTitle")} description={t("leave.emptyBody")} isCompact />
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={CalendarRange}
                title={t("leave.noneForFilter")}
                description={t("leave.noneForFilterBody")}
                action={{ label: t("common.clearFilters"), onPress: () => setFilter("all") }}
                isCompact
              />
            </Card>
          ) : (
            <Card padded={false}>
              {filtered.map((row, i) => (
                <View key={row.id}>
                  {i > 0 ? <ListSeparator /> : null}
                  <LeaveRow
                    row={row}
                    onPress={() => router.push({ pathname: studentStack.leaveDetail, params: { id: row.id } })}
                  />
                </View>
              ))}
            </Card>
          )}
          {rows.length >= LEAVE_LIMIT ? (
            <Text variant="footnote" color="muted" className="text-center">
              {t("leave.limit", { count: LEAVE_LIMIT })}
            </Text>
          ) : null}
        </View>
      </Screen>

      {studentId && hasActiveStay ? (
        <LeaveRequestSheet
          isOpen={isFormOpen}
          onOpenChange={setFormOpen}
          studentId={studentId}
          today={today}
          existing={rows}
          onCreated={() => setFilter("all")}
        />
      ) : null}
    </>
  );
}

export default function StudentLeaveRoute() {
  return (
    <AmbientGround>
      <StudentKycGate>
        <StudentLeaveScreen />
      </StudentKycGate>
    </AmbientGround>
  );
}
