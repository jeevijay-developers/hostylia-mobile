/**
 * Warden Students — FlashList of active students in assigned property.
 * Tapping a student navigates to the detail screen.
 */
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FlatList } from "react-native";
import { User, Users } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenSearchBar } from "@/components/warden/ui";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useStudentsInProperty, type StudentInProperty } from "@/lib/ops";
import { useThemeColors } from "@/theme/use-theme-colors";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

function StudentRow({ student, index }: { student: StudentInProperty; index: number }) {
  const router = useRouter();
  const colors = useThemeColors();
  const activeAlloc = student.allocations?.find((a) => a.status === "ACTIVE");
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
      <View className="flex-1 min-w-0">
        <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
          {student.full_name}
        </Text>
        <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={1}>
          {student.admission_number}
          {room ? ` · Room ${room}` : ""}
          {block ? ` · ${block}` : ""}
          {bed ? ` · Bed ${bed}` : ""}
        </Text>
      </View>
      <Text className="text-muted-foreground text-lg">›</Text>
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

  const filtered = useMemo(() => {
    const list = studentsQ.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.admission_number.toLowerCase().includes(q),
    );
  }, [studentsQ.data, search]);

  return (
    <WardenScreenChrome>
      <View className="border-b border-border bg-background px-4 pb-3 pr-16 pt-3">
        <Text className="text-2xl font-bold text-foreground">{t("warden.studentsScreen.title")}</Text>
        <Text className="mt-1 text-sm text-muted-foreground">
          {t("warden.studentsScreen.subtitle")}
        </Text>
      </View>

      <View className="px-4 py-3">
        <WardenSearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t("warden.studentsScreen.searchPlaceholder")}
        />
      </View>

      {!studentsQ.isLoading && (
        <View className="flex-row items-center gap-1.5 px-4 py-2 bg-default border-b border-border">
          <Users size={12} color={colors.mutedForeground} strokeWidth={1.8} />
          <Text className="text-xs text-muted-foreground">
            {t("warden.studentsScreen.count", { count: filtered.length })}
          </Text>
        </View>
      )}

      {studentsQ.isLoading && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
          <Text className="mt-3 text-sm text-muted-foreground">
            {t("warden.studentsScreen.loading")}
          </Text>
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
