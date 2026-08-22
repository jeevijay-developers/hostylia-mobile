/**
 * Warden Daily Brief — real KPIs from Supabase + quick actions + activity feed.
 */
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  DoorOpen,
  MessageSquareWarning,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Utensils,
} from "lucide-react-native";

import { EmptyState } from "@/components/EmptyState";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useAttendance, useGatePasses, useStudentsInProperty, useVisitors } from "@/lib/ops";
import { useComplaints, PENDING_COMPLAINT_STATUSES } from "@/lib/complaint";
import { useRecentActivity } from "@/lib/warden-activity";
import { colors } from "@/theme/colors";

// ── KPI Card ──────────────────────────────────────────────────────────────────

interface KpiCardProps {
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  label: string;
  value: number | string;
  loading?: boolean;
  iconColor: string;
  iconBg: string;
  onPress?: () => void;
}

function KpiCard({ icon: Icon, label, value, loading, iconColor, iconBg, onPress }: KpiCardProps) {
  const inner = (
    <View className="flex-1 rounded-2xl border border-border bg-card p-4">
      <View
        className="mb-2 h-9 w-9 items-center justify-center rounded-xl"
        style={{ backgroundColor: iconBg }}
      >
        <Icon size={18} color={iconColor} strokeWidth={1.8} />
      </View>
      <Text className="text-xs text-muted-foreground">{label}</Text>
      {loading ? (
        <ActivityIndicator size="small" color={iconColor} style={{ marginTop: 4, alignSelf: "flex-start" }} />
      ) : (
        <Text className="mt-0.5 text-2xl font-bold text-foreground">{value}</Text>
      )}
    </View>
  );

  if (onPress) {
    return (
      <Pressable className="flex-1" onPress={onPress} accessibilityRole="button">
        {inner}
      </Pressable>
    );
  }
  return inner;
}

// ── Quick Action Row ──────────────────────────────────────────────────────────

interface QuickActionProps {
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  label: string;
  sub: string;
  iconColor: string;
  iconBg: string;
  onPress: () => void;
}

function QuickAction({ icon: Icon, label, sub, iconColor, iconBg, onPress }: QuickActionProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <View
        className="h-10 w-10 items-center justify-center rounded-xl"
        style={{ backgroundColor: iconBg }}
      >
        <Icon size={20} color={iconColor} strokeWidth={1.8} />
      </View>
      <View className="flex-1">
        <Text className="text-sm font-semibold text-foreground">{label}</Text>
        <Text className="mt-0.5 text-xs text-muted-foreground">{sub}</Text>
      </View>
      <Text className="text-muted-foreground">›</Text>
    </Pressable>
  );
}

// ── Activity Item ─────────────────────────────────────────────────────────────

function ActivityRow({ type, detail, at }: { type: string; detail: string; at: string }) {
  return (
    <View className="flex-row gap-3 py-2.5 border-b border-border last:border-b-0">
      <View className="mt-0.5 h-6 w-6 items-center justify-center rounded-full bg-primary/10">
        <ClipboardList size={12} color={colors.primary} strokeWidth={1.8} />
      </View>
      <View className="flex-1">
        <Text className="text-sm font-medium text-foreground">{type}</Text>
        <Text className="text-xs text-muted-foreground" numberOfLines={1}>{detail}</Text>
        <Text className="mt-0.5 text-xs text-muted-foreground">
          {new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </Text>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

export default function WardenBriefScreen() {
  const router = useRouter();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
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

  const pendingComplaintsCount = useMemo(
    () => (complaintsQ.data ?? []).filter((c) => PENDING_COMPLAINT_STATUSES.includes(c.status)).length,
    [complaintsQ.data],
  );

  const visitorsToday = useMemo(() => {
    return (visitorsQ.data ?? []).filter((v) => {
      const expected = v.expected_at?.slice(0, 10);
      const checkedIn = v.checked_in_at?.slice(0, 10);
      return expected === today || checkedIn === today;
    });
  }, [visitorsQ.data, today]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Greeting */}
      <View className="px-4 pt-5 pb-4">
        <Text className="text-lg font-bold text-foreground">{greeting}, Warden</Text>
        <Text className="mt-0.5 text-sm text-muted-foreground">
          {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        </Text>
      </View>

      {/* KPI Grid */}
      <View className="gap-3 px-4 pb-4">
        <View className="flex-row gap-3">
          <KpiCard
            icon={Users}
            label="Total Students"
            value={studentsQ.data?.length ?? 0}
            loading={studentsQ.isLoading}
            iconColor={colors.mutedForeground}
            iconBg={colors.muted}
          />
          <KpiCard
            icon={UserCheck}
            label="Present"
            value={attendanceCounts.PRESENT}
            loading={studentsQ.isLoading}
            iconColor={colors.success}
            iconBg="#DCFCE7"
          />
        </View>
        <View className="flex-row gap-3">
          <KpiCard
            icon={UserX}
            label="Absent"
            value={attendanceCounts.ABSENT}
            loading={attendanceQ.isLoading}
            iconColor={colors.destructive}
            iconBg="#FEE2E2"
            onPress={() => router.push("/(warden)/attendance")}
          />
          <KpiCard
            icon={MessageSquareWarning}
            label="Pending Complaints"
            value={pendingComplaintsCount}
            loading={complaintsQ.isLoading}
            iconColor={colors.warning}
            iconBg="#FEF3C7"
            onPress={() => router.push("/(warden)/complaints")}
          />
        </View>
        <View className="flex-row gap-3">
          <KpiCard
            icon={DoorOpen}
            label="Gate Pending"
            value={gatePassesQ.data?.length ?? 0}
            loading={gatePassesQ.isLoading}
            iconColor={colors.warning}
            iconBg="#FEF3C7"
            onPress={() => router.push("/(warden)/gate")}
          />
          <KpiCard
            icon={UserPlus}
            label="Visitors Today"
            value={visitorsToday.length}
            loading={visitorsQ.isLoading}
            iconColor={colors.info}
            iconBg="#DBEAFE"
            onPress={() => router.push("/(warden)/gate")}
          />
        </View>
      </View>

      {/* Quick Actions */}
      <View className="px-4 mb-2">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
          Quick Actions
        </Text>
        <View className="gap-3">
          <QuickAction
            icon={CalendarCheck}
            label="Mark Attendance"
            sub="Record today's roster"
            iconColor={colors.info}
            iconBg="#DBEAFE"
            onPress={() => router.push("/(warden)/attendance")}
          />
          <QuickAction
            icon={DoorOpen}
            label="Approve Gate Passes"
            sub={`${gatePassesQ.data?.length ?? 0} pending`}
            iconColor={colors.warning}
            iconBg="#FEF3C7"
            onPress={() => router.push("/(warden)/gate")}
          />
          <QuickAction
            icon={MessageSquareWarning}
            label="View Complaints"
            sub={`${pendingComplaintsCount} open`}
            iconColor={colors.warning}
            iconBg="#FEF3C7"
            onPress={() => router.push("/(warden)/complaints")}
          />
          <QuickAction
            icon={Utensils}
            label="Manage Students"
            sub="View roster and profiles"
            iconColor={colors.primary}
            iconBg="#CCFBF1"
            onPress={() => router.push("/(warden)/students")}
          />
        </View>
      </View>

      {/* Recent Activity */}
      <View className="px-4 mt-4">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
          Recent Activity
        </Text>
        <View className="rounded-2xl border border-border bg-card px-4 py-2">
          {activityLoading && (
            <View className="py-6 items-center">
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
          {!activityLoading && recentActivity.length === 0 && (
            <View className="py-6 items-center">
              <Text className="text-sm text-muted-foreground">No activity yet today.</Text>
            </View>
          )}
          {!activityLoading && recentActivity.slice(0, 6).map((item, i) => (
            <ActivityRow key={i} type={item.type} detail={item.detail} at={item.at} />
          ))}
        </View>
      </View>
    </ScrollView>
  );
}
