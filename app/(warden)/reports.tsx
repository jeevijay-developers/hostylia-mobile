import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { BedDouble, CheckCircle2, Clock3, Users } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { WardenKpiCard } from "@/components/warden/ui";
import { PENDING_COMPLAINT_STATUSES, useComplaints } from "@/lib/complaint";
import { useAttendance, useStudentsInProperty } from "@/lib/ops";
import { useMyStaffProperty, useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <Text className="text-base font-semibold text-foreground">{title}</Text>
      {children}
    </View>
  );
}

export default function WardenReportsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const propertyQ = useMyStaffProperty(roleQ.data?.userId, undefined, roleQ.data?.tenantId);
  const propertyId = propertyQ.data ?? null;
  const permissions = useWardenPermissions();
  const today = new Date().toISOString().slice(0, 10);
  const studentsQ = useStudentsInProperty(propertyId);
  const attendanceQ = useAttendance(propertyId, today);
  const complaintsQ = useComplaints({ propertyId });
  const bedsQ = useQuery({
    queryKey: ["warden-bed-report", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("beds")
        .select("id, status")
        .eq("property_id", propertyId!)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const occupancy = useMemo(() => {
    const result = { total: 0, OCCUPIED: 0, VACANT: 0, MAINTENANCE: 0, BLOCKED: 0 };
    for (const bed of bedsQ.data ?? []) {
      result.total += 1;
      if (bed.status in result) result[bed.status as keyof typeof result] += 1;
    }
    return result;
  }, [bedsQ.data]);

  const attendance = useMemo(() => {
    const result = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
    for (const row of attendanceQ.data ?? []) {
      if (row.status in result) result[row.status as keyof typeof result] += 1;
    }
    return result;
  }, [attendanceQ.data]);

  const complaints = useMemo(() => {
    const now = Date.now();
    const open = (complaintsQ.data ?? []).filter((item) => PENDING_COMPLAINT_STATUSES.includes(item.status));
    return { open: open.length, overdue: open.filter((item) => new Date(item.sla_due_at).getTime() < now).length };
  }, [complaintsQ.data]);

  if (!permissions.can("reports_view")) {
    return (
      <View className="flex-1 bg-background">
        <WardenBackHeader title={t("warden.reports.title")} />
        <View className="flex-1 items-center justify-center px-8"><Text className="text-center text-sm text-muted-foreground">{t("warden.noPermission")}</Text></View>
      </View>
    );
  }

  const loading = propertyQ.isLoading || bedsQ.isLoading || studentsQ.isLoading || attendanceQ.isLoading || complaintsQ.isLoading;
  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.reports.title")} />
      {loading ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View className="gap-4">
            <ReportSection title={t("warden.reports.occupancy")}>
              <View className="flex-row gap-3">
                <WardenKpiCard icon={BedDouble} label={t("warden.reports.totalBeds")} value={occupancy.total} tone="muted" />
                <WardenKpiCard icon={Users} label={t("warden.reports.occupied")} value={occupancy.OCCUPIED} tone="primary" />
              </View>
              <View className="flex-row gap-3">
                <WardenKpiCard icon={CheckCircle2} label={t("warden.reports.vacant")} value={occupancy.VACANT} tone="success" />
                <WardenKpiCard icon={Clock3} label={t("warden.reports.unavailable")} value={occupancy.MAINTENANCE + occupancy.BLOCKED} tone="warning" />
              </View>
            </ReportSection>

            <ReportSection title={t("warden.reports.attendanceToday")}>
              <Text className="text-sm text-muted-foreground">
                {t("warden.reports.markedSummary", { marked: attendanceQ.data?.length ?? 0, total: studentsQ.data?.length ?? 0 })}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(["PRESENT", "ABSENT", "LATE", "ON_LEAVE"] as const).map((status) => (
                  <View key={status} className="min-w-[45%] flex-1 rounded-xl bg-default p-3">
                    <Text className="text-xs text-muted-foreground">{status.replace("_", " ")}</Text>
                    <Text className="mt-1 text-xl font-bold text-foreground">{attendance[status]}</Text>
                  </View>
                ))}
              </View>
            </ReportSection>

            <ReportSection title={t("warden.reports.complaintsSla")}>
              <View className="flex-row gap-3">
                <WardenKpiCard icon={Clock3} label={t("warden.reports.open")} value={complaints.open} tone="warning" />
                <WardenKpiCard icon={Clock3} label={t("warden.reports.overdue")} value={complaints.overdue} tone="destructive" />
              </View>
            </ReportSection>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
