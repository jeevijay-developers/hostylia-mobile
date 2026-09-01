/**
 * Warden Students — list of active students in assigned property.
 * Tapping a student navigates to the detail screen.
 */
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FlatList } from "react-native";
import { Menu, Skeleton } from "heroui-native";
import { ListFilter, User, Users } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenSearchBar } from "@/components/warden/ui";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useStudentsInProperty, type StudentInProperty } from "@/lib/ops";
import { WardenListRowsSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

type SortKey = "name" | "academicYear" | "course" | "room";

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
        router.push({ pathname: "/(warden)/student-detail", params: { id: student.id, name: student.full_name } })
      }
      accessibilityRole="button"
      className="min-h-11 flex-row items-center gap-3 border-b border-border bg-card px-4 py-3.5"
    >
      <View
        className="h-10 w-10 items-center justify-center rounded-full"
        style={{ backgroundColor: bg }}
      >
        <Text style={{ color: fg, fontSize: 13, fontWeight: "700" }}>{initials(student.full_name)}</Text>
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

export default function WardenStudentsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;
  const studentsQ = useStudentsInProperty(propertyId);

  const [search, setSearch] = useState("");
  const [sortKeys, setSortKeys] = useState(() => new Set<SortKey>(["name"]));
  const sortKey = ([...sortKeys][0] as SortKey | undefined) ?? "name";

  const sortOptions: { key: SortKey; label: string }[] = [
    { key: "name", label: t("warden.studentsScreen.sortName") },
    { key: "academicYear", label: t("warden.studentsScreen.sortYear") },
    { key: "course", label: t("warden.studentsScreen.sortCourse") },
    { key: "room", label: t("warden.studentsScreen.sortRoom") },
  ];

  const activeSortLabel =
    sortOptions.find((option) => option.key === sortKey)?.label ??
    t("warden.studentsScreen.sortName");

  const filtered = useMemo(() => {
    let list = [...(studentsQ.data ?? [])];
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.full_name.toLowerCase().includes(q) ||
          s.admission_number.toLowerCase().includes(q) ||
          (s.course_name ?? "").toLowerCase().includes(q) ||
          (s.academic_year ?? "").toLowerCase().includes(q),
      );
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
  }, [studentsQ.data, search, sortKey]);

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
          <Menu.Trigger>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("warden.studentsScreen.sortBy")}
              className="h-11 w-11 items-center justify-center rounded-xl border border-border bg-card"
            >
              <ListFilter size={18} color={colors.foreground} strokeWidth={1.8} />
            </Pressable>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Overlay />
            <Menu.Content presentation="popover" width={220}>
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

      {!studentsQ.isLoading && (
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

      {studentsQ.isLoading && (
        <View className="flex-1">
          <View className="px-4 py-2">
            <Skeleton variant="shimmer" className="h-3 w-24 rounded-md" />
          </View>
          <WardenListRowsSkeleton rows={8} />
        </View>
      )}

      {studentsQ.error && !studentsQ.isLoading && (
        <EmptyState
          title={t("warden.studentsScreen.loadError")}
          description={(studentsQ.error as Error).message}
          action={{ label: t("common.retry"), onPress: () => studentsQ.refetch() }}
        />
      )}

      {!studentsQ.isLoading && !studentsQ.error && (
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
                search.trim()
                  ? t("warden.studentsScreen.noSearchResults")
                  : t("warden.studentsScreen.empty")
              }
              description={
                search.trim()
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
