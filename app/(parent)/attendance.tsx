/**
 * Parent Attendance — last 30 days history + monthly summary from
 * v_attendance_monthly_summary. Permission-gated: can_view_attendance.
 */
import { useContext, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { ParentChildContext } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function currentMonthValue(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PRESENT: { bg: "#F0FDF4", text: "#15803D" },
  ABSENT: { bg: "#FEF2F2", text: "#DC2626" },
  LATE: { bg: "#FFFBEB", text: "#B45309" },
  ON_LEAVE: { bg: "#F0F9FF", text: "#0369A1" },
  OUT_PASS: { bg: "#F5F3FF", text: "#6D28D9" },
  NOT_MARKED: { bg: "#F6F8F8", text: "#51606B" },
};

function StatusChip({ status }: { status: string }) {
  const style = STATUS_COLORS[status] ?? STATUS_COLORS.NOT_MARKED;
  return (
    <View className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: style.bg }}>
      <Text className="text-xs font-medium" style={{ color: style.text }}>
        {status}
      </Text>
    </View>
  );
}

// ─── Monthly summary card ─────────────────────────────────────────────────────

interface MonthlySummaryRow {
  present_days: number;
  absent_days: number;
  late_days: number;
  leave_days: number;
  out_pass_days: number;
  marked_days: number;
  attendance_pct: number | null;
}

function MonthSummary({
  studentId,
  month,
}: {
  studentId: string;
  month: string;
}) {
  const { t } = useTranslation();
  const monthStart = `${month}-01`;

  const q = useQuery({
    queryKey: ["att-monthly-summary", studentId, monthStart],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_attendance_monthly_summary" as never)
        .select("*")
        .eq("student_id", studentId)
        .eq("month", monthStart)
        .maybeSingle();
      // If view doesn't exist yet, silently return null
      if (error && error.code === "42P01") return null;
      if (error) throw error;
      return data as unknown as MonthlySummaryRow | null;
    },
  });

  if (q.isLoading) return <ActivityIndicator size="small" color={colors.primary} />;
  const s = q.data;
  if (!s || s.marked_days === 0) return null;

  const stats = [
    { label: t("parent.attendance.present"), value: s.present_days, color: "#15803D" },
    { label: t("parent.attendance.absent"), value: s.absent_days, color: "#DC2626" },
    { label: t("parent.attendance.late"), value: s.late_days, color: "#B45309" },
    { label: t("parent.attendance.leave"), value: s.leave_days, color: "#0369A1" },
    {
      label: t("parent.attendance.pct"),
      value: s.attendance_pct === null ? "—" : `${s.attendance_pct}%`,
      color: colors.primary,
    },
  ];

  return (
    <View className="mx-4 mb-4 rounded-2xl border border-border bg-card p-4">
      <Text className="mb-3 text-sm font-semibold text-foreground">
        {t("parent.attendance.monthlySummary")} · {monthLabel(month)}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {stats.map((st) => (
          <View
            key={st.label}
            className="flex-1 min-w-[80px] rounded-xl border border-border bg-default/30 p-2.5"
          >
            <Text className="text-xs text-muted-foreground">{st.label}</Text>
            <Text
              className="mt-0.5 text-lg font-bold"
              style={{ color: st.color }}
            >
              {st.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Month picker ─────────────────────────────────────────────────────────────

function MonthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (m: string) => void;
}) {
  const { t } = useTranslation();
  const current = currentMonthValue();

  function shift(delta: number) {
    const [y, m] = value.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (next > current) return;
    onChange(next);
  }

  return (
    <View className="mx-4 mb-4 flex-row items-center justify-between rounded-xl border border-border bg-card p-3">
      <TouchableOpacity onPress={() => shift(-1)} accessibilityRole="button" accessibilityLabel={t("common.prev")}>
        <ChevronDown size={18} color={colors.mutedForeground} style={{ transform: [{ rotate: "90deg" }] }} />
      </TouchableOpacity>
      <Text className="text-sm font-semibold text-foreground">{monthLabel(value)}</Text>
      <TouchableOpacity
        onPress={() => shift(1)}
        disabled={value >= current}
        accessibilityRole="button"
        accessibilityLabel={t("common.next")}
      >
        <ChevronUp
          size={18}
          color={value >= current ? colors.border : colors.mutedForeground}
          style={{ transform: [{ rotate: "90deg" }] }}
        />
      </TouchableOpacity>
    </View>
  );
}

// ─── Attendance history row ───────────────────────────────────────────────────

interface AttendanceRecord {
  id: string;
  attendance_date: string;
  session: string;
  status: string;
  notes: string | null;
}

const REASON_STATUSES = ["ABSENT", "ON_LEAVE"];

function AttendanceRow({ record }: { record: AttendanceRecord }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const hasReason = REASON_STATUSES.includes(record.status);

  return (
    <View className="border-b border-border">
      <TouchableOpacity
        className="flex-row items-center justify-between px-4 py-3"
        onPress={() => hasReason && setOpen(!open)}
        activeOpacity={hasReason ? 0.7 : 1}
        accessibilityRole={hasReason ? "button" : "none"}
      >
        <View className="flex-1">
          <Text className="text-sm font-medium text-foreground">
            {record.attendance_date}
          </Text>
          <Text className="text-xs text-muted-foreground">{record.session}</Text>
        </View>
        <View className="flex-row items-center gap-2">
          <StatusChip status={record.status} />
          {hasReason && (
            open
              ? <ChevronUp size={14} color={colors.mutedForeground} />
              : <ChevronDown size={14} color={colors.mutedForeground} />
          )}
        </View>
      </TouchableOpacity>
      {hasReason && open && (
        <View className="mx-4 mb-3 rounded-lg border border-dashed border-border bg-default/30 px-3 py-2">
          <Text className="text-xs text-muted-foreground">
            {record.notes?.trim() || t("parent.attendance.noReason")}
          </Text>
        </View>
      )}
    </View>
  );
}

// ─── History list ─────────────────────────────────────────────────────────────

function AttendanceHistory({
  studentId,
  month,
}: {
  studentId: string;
  month: string;
}) {
  const { t } = useTranslation();
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

  const q = useQuery({
    queryKey: ["parent-att-detail", studentId, monthStart, monthEnd],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, attendance_date, session, status, notes")
        .eq("student_id", studentId)
        .gte("attendance_date", monthStart)
        .lte("attendance_date", monthEnd)
        .order("attendance_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AttendanceRecord[];
    },
  });

  if (q.isLoading) {
    return (
      <View className="items-center py-8">
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  if (!q.data?.length) {
    return (
      <View className="px-4 py-6">
        <Text className="text-center text-sm text-muted-foreground">
          {t("parent.attendance.noRecords")}
        </Text>
      </View>
    );
  }

  return (
    <View className="mx-4 rounded-2xl border border-border bg-card overflow-hidden">
      {q.data.map((r) => (
        <AttendanceRow key={r.id} record={r} />
      ))}
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentAttendanceScreen() {
  const { t } = useTranslation();
  const ctx = useContext(ParentChildContext);
  const [month, setMonth] = useState(currentMonthValue);

  if (!ctx?.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child } = ctx;

  if (!child.can_view_attendance) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm text-muted-foreground">
          {t("parent.attendance.noPermission")}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32, paddingTop: 16 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="mx-4 mb-4">
        <Text className="text-lg font-bold text-foreground">{child.student_name}</Text>
        <Text className="text-xs text-muted-foreground">{child.property_name}</Text>
      </View>

      <MonthPicker value={month} onChange={setMonth} />
      <MonthSummary studentId={child.student_id} month={month} />

      <View className="mx-4 mb-3">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("parent.attendance.dailyRecords")}
        </Text>
      </View>
      <AttendanceHistory studentId={child.student_id} month={month} />
    </ScrollView>
  );
}
