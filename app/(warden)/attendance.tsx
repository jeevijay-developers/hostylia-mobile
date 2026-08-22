/**
 * Warden Attendance — date selector, student roster with per-student status
 * picker, remark required for non-PRESENT, bulk-save via direct Supabase upsert.
 * Mirrors web warden.attendance.tsx adapted for React Native.
 */
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { FlatList } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Save,
  UserCheck,
  UserX,
} from "lucide-react-native";

import { EmptyState } from "@/components/EmptyState";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useAttendance, useStudentsInProperty, type StudentInProperty } from "@/lib/ops";
import { bulkMarkAttendance, type AttendanceStatus } from "@/lib/warden-mutations";
import { colors } from "@/theme/colors";

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LATE: "Late",
  ON_LEAVE: "Leave",
};

const STATUS_COLOR: Record<AttendanceStatus, string> = {
  PRESENT: colors.success,
  ABSENT: colors.destructive,
  LATE: colors.warning,
  ON_LEAVE: colors.info,
};

const STATUS_BG: Record<AttendanceStatus, string> = {
  PRESENT: "#DCFCE7",
  ABSENT: "#FEE2E2",
  LATE: "#FEF3C7",
  ON_LEAVE: "#DBEAFE",
};

const STATUSES: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "ON_LEAVE"];

// ── Date helpers ──────────────────────────────────────────────────────────────

function toDateStr(d: Date) {
  return d.toISOString().slice(0, 10);
}

function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

function formatDateDisplay(dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

// ── Summary stats ─────────────────────────────────────────────────────────────

function SummaryRow({ present, absent, late }: { present: number; absent: number; late: number }) {
  return (
    <View className="flex-row gap-2 px-4 pt-3 pb-1">
      <View className="flex-1 rounded-xl items-center py-2" style={{ backgroundColor: "#DCFCE7" }}>
        <Text style={{ color: colors.success, fontSize: 20, fontWeight: "700" }}>{present}</Text>
        <Text style={{ color: colors.success, fontSize: 10, fontWeight: "500" }}>Present</Text>
      </View>
      <View className="flex-1 rounded-xl items-center py-2" style={{ backgroundColor: "#FEE2E2" }}>
        <Text style={{ color: colors.destructive, fontSize: 20, fontWeight: "700" }}>{absent}</Text>
        <Text style={{ color: colors.destructive, fontSize: 10, fontWeight: "500" }}>Absent</Text>
      </View>
      <View className="flex-1 rounded-xl items-center py-2" style={{ backgroundColor: "#FEF3C7" }}>
        <Text style={{ color: colors.warning, fontSize: 20, fontWeight: "700" }}>{late}</Text>
        <Text style={{ color: colors.warning, fontSize: 10, fontWeight: "500" }}>Late</Text>
      </View>
    </View>
  );
}

// ── Student attendance card ───────────────────────────────────────────────────

interface AttendanceCardProps {
  student: StudentInProperty;
  effectiveStatus: AttendanceStatus;
  remark: string;
  isExpanded: boolean;
  onToggle: () => void;
  onStatusChange: (s: AttendanceStatus) => void;
  onRemarkChange: (v: string) => void;
}

function AttendanceCard({
  student,
  effectiveStatus,
  remark,
  isExpanded,
  onToggle,
  onStatusChange,
  onRemarkChange,
}: AttendanceCardProps) {
  const activeAlloc = student.allocations?.find((a) => a.status === "ACTIVE");
  const room = activeAlloc?.rooms?.room_number;
  const needsRemark = effectiveStatus !== "PRESENT";
  const missingRemark = needsRemark && !remark.trim();
  const color = STATUS_COLOR[effectiveStatus];
  const bg = STATUS_BG[effectiveStatus];

  return (
    <View
      className="mx-4 mb-2 rounded-2xl border bg-card overflow-hidden"
      style={{ borderColor: missingRemark ? colors.destructive : colors.border }}
    >
      {/* Header row */}
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        className="flex-row items-center gap-3 p-3.5"
      >
        <View
          className="h-10 w-10 items-center justify-center rounded-full"
          style={{ backgroundColor: bg }}
        >
          <Text style={{ color, fontSize: 13, fontWeight: "700" }}>
            {student.full_name.trim()[0]?.toUpperCase() ?? "S"}
          </Text>
        </View>
        <View className="flex-1 min-w-0">
          <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
            {student.full_name}
          </Text>
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {student.admission_number}
            {room ? ` · Room ${room}` : ""}
          </Text>
        </View>
        {/* Status badge */}
        <View
          className="rounded-full px-2.5 py-1 mr-2"
          style={{ backgroundColor: bg }}
        >
          <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{STATUS_LABEL[effectiveStatus]}</Text>
        </View>
        {isExpanded ? (
          <ChevronUp size={16} color={colors.mutedForeground} strokeWidth={1.8} />
        ) : (
          <ChevronDown size={16} color={colors.mutedForeground} strokeWidth={1.8} />
        )}
      </Pressable>

      {/* Expanded — status picker + remark */}
      {isExpanded && (
        <View className="px-3.5 pb-3.5 border-t border-border pt-3">
          <View className="flex-row flex-wrap gap-2 mb-3">
            {STATUSES.map((s) => {
              const selected = effectiveStatus === s;
              return (
                <Pressable
                  key={s}
                  onPress={() => onStatusChange(s)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  className="flex-row items-center gap-1.5 rounded-full px-3 py-1.5 border"
                  style={{
                    backgroundColor: selected ? STATUS_BG[s] : "transparent",
                    borderColor: selected ? STATUS_COLOR[s] : colors.border,
                  }}
                >
                  {selected && (
                    <Check size={12} color={STATUS_COLOR[s]} strokeWidth={2.5} />
                  )}
                  <Text
                    style={{
                      color: selected ? STATUS_COLOR[s] : colors.mutedForeground,
                      fontSize: 12,
                      fontWeight: selected ? "600" : "400",
                    }}
                  >
                    {STATUS_LABEL[s]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {needsRemark && (
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="Remark required — e.g. Sick, Medical Leave, Late Entry"
              placeholderTextColor={colors.mutedForeground}
              value={remark}
              onChangeText={onRemarkChange}
              style={{
                borderColor: missingRemark ? colors.destructive : colors.border,
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

export default function WardenAttendanceScreen() {
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;
  const tenantId = roleQ.data?.tenantId ?? null;

  const [date, setDate] = useState(toDateStr(new Date()));
  const studentsQ = useStudentsInProperty(propertyId);
  const attendanceQ = useAttendance(propertyId, date);
  const qc = useQueryClient();

  const [overrides, setOverrides] = useState<Record<string, AttendanceStatus>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const currentMap = useMemo(() => {
    const m: Record<string, { status: AttendanceStatus; notes: string | null }> = {};
    for (const a of attendanceQ.data ?? []) {
      m[a.student_id] = { status: a.status as AttendanceStatus, notes: a.notes };
    }
    return m;
  }, [attendanceQ.data]);

  const effective = useCallback(
    (id: string): AttendanceStatus => overrides[id] ?? currentMap[id]?.status ?? "PRESENT",
    [overrides, currentMap],
  );

  const roster = useMemo(() => studentsQ.data ?? [], [studentsQ.data]);

  const summary = useMemo(() => {
    const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
    for (const s of roster) counts[effective(s.id)]++;
    return counts;
  }, [roster, effective]);

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!propertyId || !tenantId) throw new Error("Property or tenant not resolved");

      const missingRemark = roster.find(
        (s) =>
          effective(s.id) !== "PRESENT" &&
          !(remarks[s.id] ?? currentMap[s.id]?.notes ?? "").trim(),
      );
      if (missingRemark) {
        throw new Error(`Add a remark for ${missingRemark.full_name} before saving`);
      }

      const entries = roster.map((s) => {
        const status = effective(s.id);
        return {
          student_id: s.id,
          status,
          notes:
            status === "PRESENT"
              ? undefined
              : (remarks[s.id] ?? currentMap[s.id]?.notes ?? "").trim(),
        };
      });

      await bulkMarkAttendance({
        property_id: propertyId,
        attendance_date: date,
        session: "DAILY",
        entries,
        tenant_id: tenantId,
      });
    },
    onSuccess: () => {
      Alert.alert("Saved", "Attendance saved successfully.");
      setOverrides({});
      setRemarks({});
      setExpandedIds({});
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const isToday = date === toDateStr(new Date());
  const isFuture = date > toDateStr(new Date());

  return (
    <View className="flex-1 bg-background">
      {/* Date selector */}
      <View className="flex-row items-center justify-between bg-card border-b border-border px-4 py-3">
        <Pressable
          onPress={() => setDate((d) => addDays(d, -1))}
          accessibilityRole="button"
          className="h-9 w-9 items-center justify-center rounded-full bg-muted"
        >
          <ChevronLeft size={18} color={colors.foreground} strokeWidth={1.8} />
        </Pressable>
        <View className="flex-row items-center gap-2">
          <CalendarDays size={15} color={colors.primary} strokeWidth={1.8} />
          <Text className="text-sm font-semibold text-foreground">{formatDateDisplay(date)}</Text>
          {isToday && (
            <View className="rounded-full bg-primary/10 px-2 py-0.5">
              <Text style={{ color: colors.primary, fontSize: 10, fontWeight: "600" }}>TODAY</Text>
            </View>
          )}
        </View>
        <Pressable
          onPress={() => !isFuture && setDate((d) => addDays(d, 1))}
          accessibilityRole="button"
          className="h-9 w-9 items-center justify-center rounded-full bg-muted"
          disabled={isToday}
        >
          <ChevronRight
            size={18}
            color={isToday ? colors.mutedForeground : colors.foreground}
            strokeWidth={1.8}
          />
        </Pressable>
      </View>

      {/* Summary */}
      <SummaryRow
        present={summary.PRESENT}
        absent={summary.ABSENT}
        late={summary.LATE}
      />

      {/* Bulk actions */}
      <View className="flex-row gap-2 px-4 py-3">
        <Pressable
          onPress={() => {
            const next: Record<string, AttendanceStatus> = {};
            for (const s of roster) next[s.id] = "PRESENT";
            setOverrides(next);
            setRemarks({});
          }}
          accessibilityRole="button"
          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-card py-2.5"
        >
          <Check size={14} color={colors.success} strokeWidth={2} />
          <Text className="text-sm font-medium text-foreground">Mark All Present</Text>
        </Pressable>
        <Pressable
          onPress={() => saveMut.mutate()}
          disabled={saveMut.isPending || studentsQ.isLoading}
          accessibilityRole="button"
          className="flex-[1.3] flex-row items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5"
        >
          {saveMut.isPending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Save size={14} color="#fff" strokeWidth={2} />
          )}
          <Text className="text-sm font-semibold text-primary-foreground">
            {saveMut.isPending ? "Saving…" : "Save"}
          </Text>
        </Pressable>
      </View>

      {/* Loading */}
      {(studentsQ.isLoading || attendanceQ.isLoading) && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {/* Roster */}
      {!studentsQ.isLoading && (
        <FlatList
          data={roster}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ paddingTop: 4, paddingBottom: 32 }}
          renderItem={({ item: s }) => {
            const st = effective(s.id);
            const remarkValue = remarks[s.id] ?? (overrides[s.id] ? "" : (currentMap[s.id]?.notes ?? ""));
            const isExpanded = expandedIds[s.id] ?? (st !== "PRESENT" && !remarkValue.trim());
            return (
              <AttendanceCard
                student={s}
                effectiveStatus={st}
                remark={remarkValue}
                isExpanded={isExpanded}
                onToggle={() => setExpandedIds((prev) => ({ ...prev, [s.id]: !isExpanded }))}
                onStatusChange={(v) => {
                  setOverrides((prev) => ({ ...prev, [s.id]: v }));
                  if (v === "PRESENT") {
                    setRemarks((prev) => { const copy = { ...prev }; delete copy[s.id]; return copy; });
                  }
                }}
                onRemarkChange={(v) => setRemarks((prev) => ({ ...prev, [s.id]: v }))}
              />
            );
          }}
          ListEmptyComponent={
            <EmptyState
              title="No active students"
              description="Active students will appear here once admission and allocation are complete."
            />
          }
        />

      )}
    </View>
  );
}
