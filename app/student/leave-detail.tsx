/**
 * One leave request (Phase 2), pushed above the tabs:
 * `/student/leave-detail?id=<uuid>`, from the Leave list, Attendance and
 * LEAVE_REQUEST_* notifications (`leave_request_id`).
 *
 * Status card (colour + icon), dates and day count, reason, remarks,
 * submitted / reviewed times on the property's clock, the rejection reason,
 * and the request timeline (submitted → under review → approved / rejected).
 * Read-only: there is no cancel or edit (web has none; no policy allows it).
 * Not found (bad id, or not the student's own: RLS returns no row), error +
 * retry, skeleton; pull to refresh.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarRange, CircleAlert, CircleX, EyeOff, FileText, Info, SearchX } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Banner,
  Card,
  EmptyState,
  IconWell,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonCard,
  Text,
  Timeline,
} from "@/design";
import { formatLeaveRange, LeaveStatusPill } from "@/features/leave/components";
import { leaveTimeline, leaveVisual } from "@/features/leave/model";
import { isValidLeaveId, useMyLeaveRequest } from "@/features/leave/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { usePropertyTimezone } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { leaveDayCount } from "@/schemas/leave";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-0.5" accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="caption1" color="muted">
        {label}
      </Text>
      <Text variant="body">{value}</Text>
    </View>
  );
}

function StudentLeaveDetailScreen() {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const canView = useShellWorkspace().permissions.can("attendance_view");
  const student = useStudentSelf();
  const studentId = canView ? (student.data?.id ?? null) : null;
  const tzQ = usePropertyTimezone(student.data?.property_id);
  const fmt = useFormatters(tzQ.data);
  const q = useMyLeaveRequest(studentId, id);

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("leave.noAccessTitle")} description={t("leave.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  const backToList = { label: t("leave.detail.backToList"), onPress: () => router.replace(studentStack.leave) };

  if (!isValidLeaveId(id) || (!q.isLoading && !student.isLoading && q.data === null)) {
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={SearchX}
            title={t("leave.detail.notFoundTitle")}
            description={t("leave.detail.notFoundBody")}
            action={backToList}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (q.isError && q.data === undefined) {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("leave.detail.loadError")}
            action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const row = q.data;
  if (!row) {
    return (
      <Screen contentClassName="gap-4">
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }

  const v = leaveVisual(row.status);
  const days = leaveDayCount(row.start_date, row.end_date);
  const steps = leaveTimeline(row, t, (iso) => fmt.dateTime(iso));

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentClassName="gap-4">
      <Reveal index={0}>
        <Card className="gap-3 p-5">
          <View className="flex-row items-center gap-3">
            <IconWell icon={v.icon} tone={v.tone} size={48} />
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="title3">{formatLeaveRange(row.start_date, row.end_date, locale)}</Text>
              <LeaveStatusPill status={row.status} size="md" />
            </View>
          </View>
          <Text variant="subhead" color="muted">
            {t(`leave.detail.statusBody.${row.status === "APPROVED" || row.status === "REJECTED" ? row.status : "PENDING"}`)}
          </Text>
        </Card>
      </Reveal>

      {row.status === "REJECTED" && row.rejection_reason ? (
        <Banner tone="danger" icon={CircleX} title={t("leave.detail.rejectionTitle")} description={row.rejection_reason} />
      ) : null}

      <Reveal index={1}>
        <View className="gap-3">
          <SectionHeader title={t("leave.detail.details")} />
          <Card className="gap-4">
            <View className="flex-row items-start gap-3">
              <IconWell icon={CalendarRange} tone="brand" />
              <View className="min-w-0 flex-1 gap-4">
                <Fact
                  label={t("leave.detail.dates")}
                  value={`${formatLeaveRange(row.start_date, row.end_date, locale)} · ${t("leave.days", { count: days })}`}
                />
                <Fact label={t("leave.detail.submitted")} value={fmt.dateTime(row.created_at)} />
                {row.reviewed_at ? <Fact label={t("leave.detail.reviewed")} value={fmt.dateTime(row.reviewed_at)} /> : null}
              </View>
            </View>
            <View className="flex-row items-start gap-3">
              <IconWell icon={FileText} tone="neutral" />
              <View className="min-w-0 flex-1 gap-4">
                <Fact label={t("leave.detail.reason")} value={row.reason} />
                {row.remarks ? <Fact label={t("leave.detail.remarks")} value={row.remarks} /> : null}
              </View>
            </View>
          </Card>
        </View>
      </Reveal>

      <Reveal index={2}>
        <View className="gap-3">
          <SectionHeader title={t("leave.detail.timeline")} />
          <Card>
            <Timeline steps={steps} />
          </Card>
        </View>
      </Reveal>

      <Banner tone="info" icon={Info} description={t("leave.detail.attendanceNote")} />
    </Screen>
  );
}

export default function StudentLeaveDetailRoute() {
  return (
    <AmbientGround>
      <StudentKycGate>
        <StudentLeaveDetailScreen />
      </StudentKycGate>
    </AmbientGround>
  );
}
