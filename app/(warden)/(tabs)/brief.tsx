/**
 * Warden Daily Brief — mirrors web warden.daily-brief.tsx layout.
 */
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ChevronRight,
  DoorOpen,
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
import { useComplaints, PENDING_COMPLAINT_STATUSES } from "@/lib/complaint";
import { useAttendance, useGatePasses, useStudentsInProperty, useVisitors } from "@/lib/ops";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { wardenTab } from "@/lib/routes";
import { useResolvedRole } from "@/lib/user-role";
import { useRecentActivity } from "@/lib/warden-activity";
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
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: tabBarInset, gap: 24 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="gap-3">
          <View className="flex-row gap-3">
            <WardenKpiCard
              icon={Users}
              label={t("warden.totalStudents")}
              value={studentsQ.data?.length ?? 0}
              loading={studentsQ.isLoading}
              tone="muted"
            />
            <WardenKpiCard
              icon={UserCheck}
              label={t("warden.present")}
              value={attendanceCounts.PRESENT}
              loading={studentsQ.isLoading}
              tone="success"
            />
          </View>
          <View className="flex-row gap-3">
            <WardenKpiCard
              icon={UserX}
              label={t("warden.absent")}
              value={attendanceCounts.ABSENT}
              loading={attendanceQ.isLoading}
              tone="destructive"
            />
            <WardenKpiCard
              icon={MessageSquareWarning}
              label={t("warden.pendingComplaints")}
              value={pendingComplaints.length}
              loading={complaintsQ.isLoading}
              tone="warning"
              onPress={() => router.push(wardenTab.complaints)}
            />
          </View>
          <View className="flex-row gap-3">
            <WardenKpiCard
              icon={DoorOpen}
              label={t("warden.gatePending")}
              value={gatePassesQ.data?.length ?? 0}
              loading={gatePassesQ.isLoading}
              tone="warning"
              onPress={() => router.push(wardenTab.gate)}
            />
            <WardenKpiCard
              icon={UserPlus}
              label={t("warden.visitorsToday")}
              value={visitorsToday.length}
              loading={visitorsQ.isLoading}
              tone="info"
              onPress={() => router.push(wardenTab.gate)}
            />
          </View>
        </View>

        <Pressable
          onPress={() => router.push("/(warden)/mess")}
          accessibilityRole="button"
          accessibilityLabel={t("warden.manageMess")}
          className="flex-row items-center justify-between gap-3 rounded-lg border border-border bg-card p-4"
        >
          <View className="flex-row items-center gap-3">
            <View
              className="h-9 w-9 items-center justify-center rounded-full"
              style={{ backgroundColor: `${colors.primary}1A` }}
            >
              <Utensils size={16} color={colors.primary} strokeWidth={2} />
            </View>
            <View className="flex-1">
              <Text className="text-sm font-medium text-foreground">{t("warden.manageMess")}</Text>
              <Text className="text-xs text-muted-foreground">{t("warden.manageMessSub")}</Text>
            </View>
          </View>
          <ChevronRight size={16} color={colors.mutedForeground} strokeWidth={2} />
        </Pressable>

        <KycApprovalQueueCard />

        <WardenSectionCard
          title={t("warden.recentActivity")}
          actionLabel={recentActivity.length > 5 ? t("warden.seeAll") : undefined}
          onAction={recentActivity.length > 5 ? () => router.push("/(warden)/activity") : undefined}
        >
          {activityLoading ? (
            <View className="items-center py-6">
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : null}
          {!activityLoading && recentActivity.length === 0 ? (
            <WardenEmptyState title={t("warden.noActivity")} />
          ) : null}
          {!activityLoading &&
            recentActivity.slice(0, 5).map((item, i) => (
              <ActivityRow key={`${item.at}-${i}`} type={item.type} detail={item.detail} at={item.at} />
            ))}
        </WardenSectionCard>
      </ScrollView>
    </WardenScreenChrome>
  );
}
