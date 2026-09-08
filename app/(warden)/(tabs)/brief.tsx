/**
 * Warden Daily Brief — mirrors web warden.daily-brief.tsx layout.
 */
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";

import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  BarChart3,
  ChevronRight,
  DoorOpen,
  Megaphone,
  MessageSquareWarning,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Utensils,
} from "lucide-react-native";

import { WardenActivityIcon } from "@/components/warden/WardenActivityIcon";
import { KycApprovalQueueCard } from "@/components/warden/KycApprovalQueue";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenEmptyState, WardenKpiCard, WardenSectionCard } from "@/components/warden/ui";
import { useWardenTabBarInset } from "@/hooks/use-warden-tab-bar-inset";
import { debugSessionLog } from "@/lib/debug-session-log";
import { useComplaints, PENDING_COMPLAINT_STATUSES } from "@/lib/complaint";
import { useAttendance, useGatePasses, useStudentsInProperty, useVisitors } from "@/lib/ops";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { wardenStack, wardenTab } from "@/lib/routes";
import { useResolvedRole } from "@/lib/user-role";
import { useRecentActivity } from "@/lib/warden-activity";
import { WardenActivityListSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

function ActivityRow({ type, detail, at }: { type: string; detail: string; at: string }) {
  return (
    <View className="flex-row items-start gap-3 py-2">
      <WardenActivityIcon type={type} />
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground">{type}</Text>
        <Text className="text-xs text-muted-foreground" numberOfLines={2}>
          {detail}
        </Text>
        <Text className="text-xs text-muted-foreground">{new Date(at).toLocaleString()}</Text>
      </View>
    </View>
  );
}

function QuickLink({
  icon: Icon,
  title,
  subtitle,
  onPress,
  accessibilityLabel,
}: {
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  title: string;
  subtitle: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="flex-row items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3"
    >
      <View
        className="h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `${colors.primary}1A` }}
      >
        <Icon size={16} color={colors.primary} strokeWidth={2} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-medium text-foreground">{title}</Text>
        <Text className="text-xs text-muted-foreground" numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <View className="shrink-0">
        <ChevronRight size={16} color={colors.mutedForeground} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

export default function WardenBriefScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useWardenTabBarInset();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId, undefined, roleQ.data?.tenantId);
  const propertyId = propQ.data ?? null;
  const today = new Date().toISOString().slice(0, 10);

  const studentsQ = useStudentsInProperty(propertyId);
  const attendanceQ = useAttendance(propertyId, today);
  const complaintsQ = useComplaints({ propertyId });
  const gatePassesQ = useGatePasses(propertyId, ["PENDING_WARDEN", "PENDING_PARENT"]);
  const visitorsQ = useVisitors(propertyId);
  const { items: recentActivity, isLoading: activityLoading } = useRecentActivity(propertyId);

  const attendanceCounts = useMemo(() => {
    const currentMap = new Map<string, string>();
    for (const a of attendanceQ.data ?? []) currentMap.set(a.student_id, a.status);
    const counts = { total: 0, PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
    for (const s of studentsQ.data ?? []) {
      counts.total++;
      const status = currentMap.get(s.id) ?? "PRESENT";
      if (status in counts) counts[status as keyof typeof counts]++;
    }
    return counts;
  }, [studentsQ.data, attendanceQ.data]);

  const pendingComplaints = useMemo(
    () =>
      (complaintsQ.data ?? [])
        .filter((c) => PENDING_COMPLAINT_STATUSES.includes(c.status))
        .sort((a, b) => new Date(a.sla_due_at).getTime() - new Date(b.sla_due_at).getTime()),
    [complaintsQ.data],
  );

  const visitorsToday = useMemo(() => {
    return (visitorsQ.data ?? []).filter((v) => {
      const expected = v.expected_at?.slice(0, 10);
      const checkedIn = v.checked_in_at?.slice(0, 10);
      return expected === today || checkedIn === today;
    });
  }, [visitorsQ.data, today]);

  return (
    <WardenScreenChrome>
      <KeyboardAwareScroll
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: tabBarInset, gap: 12 }}
        bottomExtra={16}
      >
        <View className="-mx-1.5 flex-row flex-wrap gap-y-3">
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={Users}
              label={t("warden.totalStudents")}
              value={studentsQ.data?.length ?? 0}
              loading={studentsQ.isLoading}
              tone="muted"
              onPress={() => router.push(wardenTab.students)}
            />
          </View>
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={UserCheck}
              label={t("warden.present")}
              value={attendanceCounts.PRESENT}
              loading={studentsQ.isLoading}
              tone="success"
              onPress={() =>
                router.push({
                  pathname: wardenTab.students,
                  params: { attendance: "PRESENT" },
                })
              }
            />
          </View>
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={UserX}
              label={t("warden.absent")}
              value={attendanceCounts.ABSENT}
              loading={attendanceQ.isLoading}
              tone="destructive"
              onPress={() =>
                router.push({
                  pathname: wardenTab.students,
                  params: { attendance: "ABSENT" },
                })
              }
            />
          </View>
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={MessageSquareWarning}
              label={t("warden.pendingComplaints")}
              value={pendingComplaints.length}
              loading={complaintsQ.isLoading}
              tone="warning"
              onPress={() => router.push(wardenTab.complaints)}
            />
          </View>
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={DoorOpen}
              label={t("warden.gatePending")}
              value={gatePassesQ.data?.length ?? 0}
              loading={gatePassesQ.isLoading}
              tone="warning"
              onPress={() =>
                router.push({
                  pathname: wardenTab.gate,
                  params: { tab: "approvals" },
                })
              }
            />
          </View>
          <View className="w-1/2 px-1.5">
            <WardenKpiCard
              icon={UserPlus}
              label={t("warden.visitorsToday")}
              value={visitorsToday.length}
              loading={visitorsQ.isLoading}
              tone="info"
              onPress={() =>
                router.push({
                  pathname: wardenTab.gate,
                  params: { tab: "visitors" },
                })
              }
            />
          </View>
        </View>

        <View className="gap-2">
          <QuickLink
            icon={Utensils}
            title={t("warden.manageMess")}
            subtitle={t("warden.manageMessSub")}
            accessibilityLabel={t("warden.manageMess")}
            onPress={() => {
              // #region agent log
              debugSessionLog({ hypothesisId: "H1", location: "brief.tsx:mess", message: "navigate mess" });
              // #endregion
              router.push(wardenStack.mess);
            }}
          />
          <QuickLink
            icon={Megaphone}
            title={t("warden.notices.title")}
            subtitle={t("warden.noticesSub")}
            accessibilityLabel={t("warden.notices.title")}
            onPress={() => {
              // #region agent log
              debugSessionLog({ hypothesisId: "H1", location: "brief.tsx:notices", message: "navigate notices" });
              // #endregion
              router.push(wardenStack.notices);
            }}
          />
          <QuickLink
            icon={BarChart3}
            title={t("warden.reports.title")}
            subtitle={t("warden.reportsSub")}
            accessibilityLabel={t("warden.reports.title")}
            onPress={() => {
              // #region agent log
              debugSessionLog({ hypothesisId: "H1", location: "brief.tsx:reports", message: "navigate reports" });
              // #endregion
              router.push(wardenStack.reports);
            }}
          />
        </View>

        <KycApprovalQueueCard />

        <WardenSectionCard
          title={t("warden.recentActivity")}
          actionLabel={recentActivity.length > 5 ? t("warden.seeAll") : undefined}
          onAction={recentActivity.length > 5 ? () => router.push("/(warden)/activity") : undefined}
        >
          {activityLoading ? (
            <WardenActivityListSkeleton rows={4} />
          ) : null}
          {!activityLoading && recentActivity.length === 0 ? (
            <WardenEmptyState title={t("warden.noActivity")} />
          ) : null}
          {!activityLoading &&
            recentActivity.slice(0, 5).map((item, i) => (
              <ActivityRow key={`${item.at}-${i}`} type={item.type} detail={item.detail} at={item.at} />
            ))}
        </WardenSectionCard>
      </KeyboardAwareScroll>
    </WardenScreenChrome>
  );
}
