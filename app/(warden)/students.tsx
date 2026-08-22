/**
 * Warden Students — FlashList of active students in assigned property.
 * Tapping a student navigates to the detail screen.
 */
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { FlatList } from "react-native";
import { Search, User, Users } from "lucide-react-native";

import { EmptyState } from "@/components/EmptyState";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useStudentsInProperty, type StudentInProperty } from "@/lib/ops";
import { colors } from "@/theme/colors";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

const AVATAR_BG = ["#DCFCE7", "#DBEAFE", "#FEF3C7", "#FCE7F3", "#CCFBF1"];
const AVATAR_FG = [colors.success, colors.info, colors.warning, "#BE185D", colors.primary];

function avatarStyle(index: number) {
  return { bg: AVATAR_BG[index % AVATAR_BG.length], fg: AVATAR_FG[index % AVATAR_FG.length] };
}

function StudentRow({ student, index }: { student: StudentInProperty; index: number }) {
  const router = useRouter();
  const activeAlloc = student.allocations?.find((a) => a.status === "ACTIVE");
  const room = activeAlloc?.rooms?.room_number;
  const block = activeAlloc?.blocks?.name;
  const bed = activeAlloc?.beds?.code;
  const { bg, fg } = avatarStyle(index);

  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/(warden)/student-detail", params: { id: student.id, name: student.full_name } })
      }
      accessibilityRole="button"
      className="flex-row items-center gap-3 px-4 py-3.5 border-b border-border bg-card"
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
    <View className="flex-1 bg-background">
      {/* Search bar */}
      <View className="flex-row items-center gap-2 px-4 py-3 border-b border-border bg-card">
        <Search size={16} color={colors.mutedForeground} strokeWidth={1.8} />
        <TextInput
          className="flex-1 text-sm text-foreground"
          placeholder="Search by name or student ID…"
          placeholderTextColor={colors.mutedForeground}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      {/* Student count header */}
      {!studentsQ.isLoading && (
        <View className="flex-row items-center gap-1.5 px-4 py-2 bg-muted border-b border-border">
          <Users size={12} color={colors.mutedForeground} strokeWidth={1.8} />
          <Text className="text-xs text-muted-foreground">
            {filtered.length} student{filtered.length !== 1 ? "s" : ""}
            {search.trim() ? " matching" : " active"}
          </Text>
        </View>
      )}

      {studentsQ.isLoading && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
          <Text className="mt-3 text-sm text-muted-foreground">Loading students…</Text>
        </View>
      )}

      {studentsQ.error && !studentsQ.isLoading && (
        <EmptyState
          title="Could not load students"
          description={(studentsQ.error as Error).message}
          action={{ label: "Retry", onPress: () => studentsQ.refetch() }}
        />
      )}

      {!studentsQ.isLoading && !studentsQ.error && (
        <FlatList
          data={filtered}
          keyExtractor={(s) => s.id}
          renderItem={({ item, index }) => <StudentRow student={item} index={index} />}
          ListEmptyComponent={
            <EmptyState
              illustration={<User size={48} color={colors.mutedForeground} strokeWidth={1.2} />}
              title={search.trim() ? "No students match your search" : "No active students"}
              description={
                search.trim()
                  ? "Try a different name or student ID."
                  : "Active students will appear here once admission and allocation are complete."
              }
            />
          }
        />
      )}
    </View>
  );
}
