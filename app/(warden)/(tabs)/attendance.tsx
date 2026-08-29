/**
 * Warden Attendance — date selector, student roster with per-student status
 * picker, remark required for non-PRESENT, bulk-save via direct Supabase upsert.
 * Mirrors web warden.attendance.tsx adapted for React Native.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { useNavigation } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Save,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenFilterChips, WardenSearchBar } from "@/components/warden/ui";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useAttendance, useStudentsInProperty, type StudentInProperty } from "@/lib/ops";
import { bulkMarkAttendance, type AttendanceStatus } from "@/lib/warden-mutations";
import { useThemeColors } from "@/theme/use-theme-colors";

// ── Status config ─────────────────────────────────────────────────────────────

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

function SummaryRow({
  present,
  absent,
  late,
  leave,
}: {
  present: number;
  absent: number;
  late: number;
  leave: number;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const items = [
    { label: t("warden.attendanceScreen.status.PRESENT"), value: present, fg: colors.success, bg: colors.successSoft },
    { label: t("warden.attendanceScreen.status.ABSENT"), value: absent, fg: colors.destructive, bg: colors.destructiveSoft },
    { label: t("warden.attendanceScreen.status.LATE"), value: late, fg: colors.warning, bg: colors.warningSoft },
    { label: t("warden.attendanceScreen.status.ON_LEAVE"), value: leave, fg: colors.info, bg: colors.infoSoft },
  ];
  return (
    <View className="flex-row gap-2 px-4 pt-3 pb-1">
      {items.map((item) => (
        <View
          key={item.label}
          className="flex-1 items-center rounded-xl py-2"
          style={{ backgroundColor: item.bg }}
        >
          <Text style={{ color: item.fg, fontSize: 20, fontWeight: "700" }}>{item.value}</Text>
          <Text style={{ color: item.fg, fontSize: 10, fontWeight: "500" }} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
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
  const { t } = useTranslation();
  const colors = useThemeColors();
  const activeAlloc = student.allocations?.find((a) => a.status === "ACTIVE");
  const room = activeAlloc?.rooms?.room_number;
  const needsRemark = effectiveStatus !== "PRESENT";
  const missingRemark = needsRemark && !remark.trim();
  const color = {
    PRESENT: colors.success,
    ABSENT: colors.destructive,
    LATE: colors.warning,
    ON_LEAVE: colors.info,
  }[effectiveStatus];
  const bg = {
    PRESENT: colors.successSoft,
    ABSENT: colors.destructiveSoft,
    LATE: colors.warningSoft,
    ON_LEAVE: colors.infoSoft,
  }[effectiveStatus];
  const label = t(`warden.attendanceScreen.status.${effectiveStatus}`);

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
          <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{label}</Text>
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
              const optionColor = {
                PRESENT: colors.success,
                ABSENT: colors.destructive,
                LATE: colors.warning,
                ON_LEAVE: colors.info,
              }[s];
              const optionBg = {
                PRESENT: colors.successSoft,
                ABSENT: colors.destructiveSoft,
                LATE: colors.warningSoft,
                ON_LEAVE: colors.infoSoft,
              }[s];
              return (
                <Pressable
                  key={s}
                  onPress={() => onStatusChange(s)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  className="min-h-11 flex-row items-center gap-1.5 rounded-full border px-3"
                  style={{
                    backgroundColor: selected ? optionBg : "transparent",
                    borderColor: selected ? optionColor : colors.border,
                  }}
                >
                  {selected && (
                    <Check size={12} color={optionColor} strokeWidth={2.5} />
                  )}
                  <Text
                    style={{
                      color: selected ? optionColor : colors.mutedForeground,
                      fontSize: 12,
                      fontWeight: selected ? "600" : "400",
                    }}
                  >
                    {t(`warden.attendanceScreen.status.${s}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {needsRemark && (
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder={t("warden.attendanceScreen.remarkPlaceholder")}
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
  const { t } = useTranslation();
  const colors = useThemeColors();
  const navigation = useNavigation();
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
  const [search, setSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | AttendanceStatus>("ALL");
  const bypassLeaveRef = useRef(false);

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
  const rooms = useMemo(
    () =>
      Array.from(
        new Set(
          roster
            .map((student) => student.allocations?.find((a) => a.status === "ACTIVE")?.rooms?.room_number)
            .filter((room): room is string => !!room),
        ),
      ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [roster],
  );

  const filteredRoster = useMemo(() => {
    const query = search.trim().toLowerCase();
    return roster.filter((student) => {
      const room = student.allocations?.find((a) => a.status === "ACTIVE")?.rooms?.room_number;
      const matchesSearch =
        !query ||
        student.full_name.toLowerCase().includes(query) ||
        student.admission_number.toLowerCase().includes(query);
      const matchesRoom = roomFilter === "ALL" || room === roomFilter;
      const matchesStatus = statusFilter === "ALL" || effective(student.id) === statusFilter;
      return matchesSearch && matchesRoom && matchesStatus;
    });
  }, [effective, roomFilter, roster, search, statusFilter]);

  const summary = useMemo(() => {
    const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
    for (const s of roster) counts[effective(s.id)]++;
    return counts;
  }, [roster, effective]);

  const isDirty = Object.keys(overrides).length > 0 || Object.keys(remarks).length > 0;

  const discardDraft = useCallback(() => {
    setOverrides({});
    setRemarks({});
    setExpandedIds({});
  }, []);

  const changeDate = useCallback(
    (nextDate: string) => {
      const apply = () => {
        discardDraft();
        setDate(nextDate);
      };
      if (!isDirty) {
        apply();
        return;
      }
      Alert.alert(
        t("warden.attendanceScreen.unsavedTitle"),
        t("warden.attendanceScreen.unsavedMessage"),
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("warden.attendanceScreen.discard"), style: "destructive", onPress: apply },
        ],
      );
    },
    [discardDraft, isDirty, t],
  );

  useEffect(() => {
    return navigation.addListener("beforeRemove", (event) => {
      if (!isDirty || bypassLeaveRef.current) {
        bypassLeaveRef.current = false;
        return;
      }
      event.preventDefault();
      Alert.alert(
        t("warden.attendanceScreen.unsavedTitle"),
        t("warden.attendanceScreen.leaveMessage"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("warden.attendanceScreen.discard"),
            style: "destructive",
            onPress: () => {
              bypassLeaveRef.current = true;
              discardDraft();
              navigation.dispatch(event.data.action);
            },
          },
        ],
      );
    });
  }, [discardDraft, isDirty, navigation, t]);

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
      Alert.alert(t("warden.attendanceScreen.saved"), t("warden.attendanceScreen.savedMessage"));
      discardDraft();
      qc.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (e) => Alert.alert(t("common.error"), (e as Error).message),
  });

  const isToday = date === toDateStr(new Date());
  const isFuture = date > toDateStr(new Date());

  return (
    <WardenScreenChrome>
      <View className="border-b border-border bg-background px-4 pb-3 pr-16 pt-3">
        <Text className="text-2xl font-bold text-foreground">{t("warden.attendanceScreen.title")}</Text>
        <Text className="mt-1 text-sm text-muted-foreground">
          {t("warden.attendanceScreen.subtitle")}
        </Text>
      </View>

      {/* Date selector */}
      <View className="flex-row items-center justify-between bg-card border-b border-border px-4 py-3">
        <Pressable
          onPress={() => changeDate(addDays(date, -1))}
          accessibilityRole="button"
          accessibilityLabel={t("common.prev")}
          className="h-11 w-11 items-center justify-center rounded-full bg-default"
        >
          <ChevronLeft size={18} color={colors.foreground} strokeWidth={1.8} />
        </Pressable>
        <View className="flex-row items-center gap-2">
          <CalendarDays size={15} color={colors.primary} strokeWidth={1.8} />
          <Text className="text-sm font-semibold text-foreground">{formatDateDisplay(date)}</Text>
          {isToday && (
            <View className="rounded-full bg-primary/10 px-2 py-0.5">
              <Text style={{ color: colors.primary, fontSize: 10, fontWeight: "600" }}>
                {t("warden.attendanceScreen.today")}
              </Text>
            </View>
          )}
        </View>
        <Pressable
          onPress={() => !isFuture && changeDate(addDays(date, 1))}
          accessibilityRole="button"
          accessibilityLabel={t("common.next")}
          className="h-11 w-11 items-center justify-center rounded-full bg-default"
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
        leave={summary.ON_LEAVE}
      />

      <View className="gap-3 px-4 py-3">
        <WardenSearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t("warden.attendanceScreen.searchPlaceholder")}
        />
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("warden.attendanceScreen.roomFilter")}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-2">
            {[
              { value: "ALL", label: t("warden.attendanceScreen.allRooms") },
              ...rooms.map((room) => ({ value: room, label: t("warden.attendanceScreen.room", { room }) })),
            ].map((option) => {
              const active = roomFilter === option.value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setRoomFilter(option.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  className="min-h-11 justify-center rounded-full border px-3"
                  style={{
                    backgroundColor: active ? colors.primarySoft : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  }}
                >
                  <Text
                    style={{
                      color: active ? colors.primary : colors.mutedForeground,
                      fontSize: 12,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("warden.attendanceScreen.statusFilter")}
        </Text>
        <WardenFilterChips
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "ALL", label: t("warden.attendanceScreen.allStatuses") },
            ...STATUSES.map((status) => ({
              value: status,
              label: t(`warden.attendanceScreen.status.${status}`),
            })),
          ]}
        />
        <Pressable
          onPress={() => {
            const next: Record<string, AttendanceStatus> = {};
            for (const s of roster) next[s.id] = "PRESENT";
            setOverrides(next);
            setRemarks({});
          }}
          accessibilityRole="button"
          className="min-h-11 flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-4"
        >
          <Check size={14} color={colors.success} strokeWidth={2} />
          <Text className="text-sm font-medium text-foreground">
            {t("warden.attendanceScreen.markAllPresent")}
          </Text>
        </Pressable>
      </View>

      {/* Loading */}
      {(studentsQ.isLoading || attendanceQ.isLoading) && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {(studentsQ.error || attendanceQ.error) && !studentsQ.isLoading && !attendanceQ.isLoading && (
        <EmptyState
          title={t("warden.attendanceScreen.loadError")}
          description={((studentsQ.error ?? attendanceQ.error) as Error).message}
          action={{
            label: t("common.retry"),
            onPress: () => {
              void studentsQ.refetch();
              void attendanceQ.refetch();
            },
          }}
        />
      )}

      {/* Roster */}
      {!studentsQ.isLoading && !attendanceQ.isLoading && !studentsQ.error && !attendanceQ.error && (
        <FlatList
          data={filteredRoster}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ paddingTop: 4, paddingBottom: 116 }}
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
              title={t("warden.studentsScreen.empty")}
              description={
                search.trim() || roomFilter !== "ALL" || statusFilter !== "ALL"
                  ? t("warden.attendanceScreen.noMatches")
                  : t("warden.studentsScreen.emptyHint")
              }
            />
          }
        />

      )}

      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-card px-4 py-3">
        <Pressable
          onPress={() => saveMut.mutate()}
          disabled={saveMut.isPending || studentsQ.isLoading || roster.length === 0 || !isDirty}
          accessibilityRole="button"
          className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-primary px-4"
          style={{ opacity: saveMut.isPending || roster.length === 0 || !isDirty ? 0.55 : 1 }}
        >
          {saveMut.isPending ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <Save size={16} color={colors.primaryForeground} strokeWidth={2} />
          )}
          <Text className="text-sm font-semibold text-primary-foreground">
            {saveMut.isPending
              ? t("warden.attendanceScreen.saving")
              : t("warden.attendanceScreen.saveChanges", { count: Object.keys(overrides).length })}
          </Text>
        </Pressable>
      </View>
    </WardenScreenChrome>
  );
}
