/**
 * Warden Students — list of active students in assigned property.
 * Tapping a student navigates to the detail screen.
 * Supports optional `attendance` query param (PRESENT | ABSENT | LATE | ON_LEAVE)
 * from Brief KPI deep-links for today’s attendance filter.
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FlatList } from "react-native";
import { Menu, Skeleton } from "heroui-native";
import { ListFilter, User, Users, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenSearchBar } from "@/components/warden/ui";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import {
  useAttendance,
  useStudentsInProperty,
  type StudentInProperty,
} from "@/lib/ops";
import { WardenListRowsSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

type SortKey = "name" | "academicYear" | "course" | "room";
type AttendanceFilter = "PRESENT" | "ABSENT" | "LATE" | "ON_LEAVE";

const ATTENDANCE_FILTERS = new Set<AttendanceFilter>([
  "PRESENT",
  "ABSENT",
  "LATE",
  "ON_LEAVE",
]);

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

function activeAllocation(student: StudentInProperty) {
  return student.allocations?.find((a) => a.status === "ACTIVE");
}

function roomSortKey(student: StudentInProperty) {
  const alloc = activeAllocation(student);
  const room = alloc?.rooms?.room_number ?? "";
  const bed = alloc?.beds?.code ?? "";
  return `${room}\0${bed}`.toLowerCase();
}

function StudentRow({ student, index }: { student: StudentInProperty; index: number }) {
  const router = useRouter();
  const colors = useThemeColors();
  const activeAlloc = activeAllocation(student);
  const room = activeAlloc?.rooms?.room_number;
  const block = activeAlloc?.blocks?.name;
  const bed = activeAlloc?.beds?.code;
  const avatarColors = [
    { bg: colors.successSoft, fg: colors.success },
    { bg: colors.infoSoft, fg: colors.info },
    { bg: colors.warningSoft, fg: colors.warning },
    { bg: colors.destructiveSoft, fg: colors.destructive },
    { bg: colors.primarySoft, fg: colors.primary },
  ];
  const { bg, fg } = avatarColors[index % avatarColors.length];

  const academicBits = [student.academic_year, student.course_name].filter(Boolean).join(" · ");

  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/(warden)/student-detail",
          params: { id: student.id, name: student.full_name },
        })
      }
      accessibilityRole="button"
      className="min-h-11 flex-row items-center gap-3 border-b border-border bg-card px-4 py-3.5"
    >
      <View
        className="h-10 w-10 items-center justify-center rounded-full"
        style={{ backgroundColor: bg }}
      >
        <Text style={{ color: fg, fontSize: 13, fontWeight: "700" }}>
          {initials(student.full_name)}
        </Text>
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
          {student.full_name}
        </Text>
        <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={1}>
          {student.admission_number}
          {room ? ` · Room ${room}` : ""}
          {block ? ` · ${block}` : ""}
          {bed ? ` · Bed ${bed}` : ""}
        </Text>
        {academicBits ? (
          <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={1}>
            {academicBits}
          </Text>
        ) : null}
      </View>
      <Text className="text-lg text-muted-foreground">›</Text>
    </Pressable>
  );
}

function parseAttendanceParam(value: string | string[] | undefined): AttendanceFilter | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const upper = raw.toUpperCase() as AttendanceFilter;
  return ATTENDANCE_FILTERS.has(upper) ? upper : null;
}

export default function WardenStudentsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ attendance?: string | string[] }>();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;
  const studentsQ = useStudentsInProperty(propertyId);
  const today = new Date().toISOString().slice(0, 10);
  const attendanceQ = useAttendance(propertyId, today);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortKeys, setSortKeys] = useState(() => new Set<SortKey>(["name"]));
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter | null>(() =>
    parseAttendanceParam(params.attendance),
  );
  const sortKey = ([...sortKeys][0] as SortKey | undefined) ?? "name";

  useEffect(() => {
    setAttendanceFilter(parseAttendanceParam(params.attendance));
  }, [params.attendance]);

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: "name", label: t("warden.studentsScreen.sortName") },
    { key: "academicYear", label: t("warden.studentsScreen.sortYear") },
    { key: "course", label: t("warden.studentsScreen.sortCourse") },
    { key: "room", label: t("warden.studentsScreen.sortRoom") },
  ];

  const activeSortLabel =
    sortOptions.find((option) => option.key === sortKey)?.label ??
    t("warden.studentsScreen.sortName");

  const attendanceLabel = attendanceFilter
    ? t(`warden.attendanceScreen.status.${attendanceFilter}`)
    : null;

  const statusByStudent = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of attendanceQ.data ?? []) {
      map.set(row.student_id, row.status);
    }
    return map;
  }, [attendanceQ.data]);

  const filtered = useMemo(() => {
    let list = [...(studentsQ.data ?? [])];
    const q = debouncedSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.full_name.toLowerCase().includes(q) ||
          s.admission_number.toLowerCase().includes(q) ||
          (s.course_name ?? "").toLowerCase().includes(q) ||
          (s.academic_year ?? "").toLowerCase().includes(q),
      );
    }

    if (attendanceFilter) {
      list = list.filter((s) => {
        // Match Brief KPI logic: unmarked students count as PRESENT.
        const status = statusByStudent.get(s.id) ?? "PRESENT";
        return status === attendanceFilter;
      });
    }

    list.sort((a, b) => {
      if (sortKey === "academicYear") {
        const ay = (a.academic_year ?? "").localeCompare(b.academic_year ?? "", undefined, {
          numeric: true,
          sensitivity: "base",
        });
        if (ay !== 0) return ay;
      } else if (sortKey === "course") {
        const course = (a.course_name ?? "").localeCompare(b.course_name ?? "", undefined, {
          sensitivity: "base",
        });
        if (course !== 0) return course;
      } else if (sortKey === "room") {
        const room = roomSortKey(a).localeCompare(roomSortKey(b), undefined, { numeric: true });
        if (room !== 0) return room;
      }
      return a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" });
    });

    return list;
  }, [studentsQ.data, debouncedSearch, sortKey, attendanceFilter, statusByStudent]);

  function clearAttendanceFilter() {
    setAttendanceFilter(null);
    router.setParams({ attendance: undefined });
  }

  const listLoading = studentsQ.isLoading || (attendanceFilter != null && attendanceQ.isLoading);

  return (
    <WardenScreenChrome>
      <View className="flex-row items-center gap-2 border-b border-border px-4 pb-3 pt-3">
        <View className="min-w-0 flex-1">
          <WardenSearchBar
            value={search}
            onChangeText={setSearch}
            placeholder={t("warden.studentsScreen.searchPlaceholder")}
          />
        </View>
        <Menu>
          <Menu.Trigger asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("warden.studentsScreen.sortBy")}
              hitSlop={8}
              className="h-11 w-11 items-center justify-center rounded-xl border border-border bg-card"
            >
              <ListFilter size={18} color={colors.foreground} strokeWidth={1.8} />
            </Pressable>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Overlay />
            <Menu.Content presentation="popover" width={220} placement="bottom">
              <Menu.Label>{t("warden.studentsScreen.sortBy")}</Menu.Label>
              <Menu.Group
                selectionMode="single"
                selectedKeys={sortKeys}
                onSelectionChange={(keys) => {
                  if (keys.size > 0) setSortKeys(keys as Set<SortKey>);
                }}
              >
                {sortOptions.map((option) => (
                  <Menu.Item key={option.key} id={option.key}>
                    <Menu.ItemIndicator />
                    <Menu.ItemTitle>{option.label}</Menu.ItemTitle>
                  </Menu.Item>
                ))}
              </Menu.Group>
            </Menu.Content>
          </Menu.Portal>
        </Menu>
      </View>

      {attendanceFilter && attendanceLabel ? (
        <View className="flex-row items-center gap-2 border-b border-border bg-card px-4 py-2">
          <Pressable
            onPress={clearAttendanceFilter}
            accessibilityRole="button"
            accessibilityLabel={t("warden.studentsScreen.clearAttendanceFilter")}
            className="min-h-9 flex-row items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3"
          >
            <Text className="text-xs font-medium text-primary">
              {t("warden.studentsScreen.attendanceFilter", {
                status: attendanceLabel,
              })}
            </Text>
            <X size={12} color={colors.primary} strokeWidth={2} />
          </Pressable>
        </View>
      ) : null}

      {!listLoading && (
        <View className="flex-row items-center justify-between border-b border-border bg-default px-4 py-2">
          <View className="flex-row items-center gap-1.5">
            <Users size={12} color={colors.mutedForeground} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground">
              {t("warden.studentsScreen.count", { count: filtered.length })}
            </Text>
          </View>
          <Text className="text-xs text-muted-foreground">
            {t("warden.studentsScreen.sortedBy", { sort: activeSortLabel })}
          </Text>
        </View>
      )}

      {listLoading && (
        <View className="flex-1">
          <View className="px-4 py-2">
            <Skeleton variant="shimmer" className="h-3 w-24 rounded-md" />
          </View>
          <WardenListRowsSkeleton rows={8} />
        </View>
      )}

      {studentsQ.error && !listLoading && (
        <EmptyState
          title={t("warden.studentsScreen.loadError")}
          description={(studentsQ.error as Error).message}
          action={{ label: t("common.retry"), onPress: () => studentsQ.refetch() }}
        />
      )}

      {!listLoading && !studentsQ.error && (
        <FlatList
          data={filtered}
          keyExtractor={(s) => s.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          renderItem={({ item, index }) => <StudentRow student={item} index={index} />}
          contentContainerStyle={{ paddingBottom: 100 }}
          ListEmptyComponent={
            <EmptyState
              illustration={<User size={48} color={colors.mutedForeground} strokeWidth={1.2} />}
              title={
                debouncedSearch.trim() || attendanceFilter
                  ? t("warden.studentsScreen.noSearchResults")
                  : t("warden.studentsScreen.empty")
              }
              description={
                attendanceFilter
                  ? t("warden.studentsScreen.attendanceFilterEmpty", {
                      status: attendanceLabel,
                    })
                  : debouncedSearch.trim()
                    ? t("warden.studentsScreen.searchHint")
                    : t("warden.studentsScreen.emptyHint")
              }
            />
          }
        />
      )}
    </WardenScreenChrome>
  );
}
