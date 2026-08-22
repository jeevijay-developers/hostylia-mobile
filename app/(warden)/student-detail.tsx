/**
 * Warden Student Detail — profile fields the warden can view.
 * Reached from students.tsx via router.push.
 */
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { BedDouble, CalendarDays, Hash, Home } from "lucide-react-native";

import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

interface StudentDetail {
  id: string;
  full_name: string;
  admission_number: string;
  phone: string | null;
  status: string;
  created_at: string;
  allocations: Array<{
    id: string;
    status: string;
    start_date: string | null;
    beds: { code: string } | null;
    rooms: { room_number: string; floor_id: string | null } | null;
    blocks: { name: string } | null;
  }>;
}

function useStudentDetail(studentId: string | null) {
  return useQuery({
    queryKey: ["student-detail", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id, full_name, admission_number, phone, status, created_at, allocations(id, status, start_date, beds(code), rooms(room_number, floor_id), blocks(name))",
        )
        .eq("id", studentId!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as StudentDetail | null;
    },
  });
}

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View className="flex-row justify-between py-3 border-b border-border">
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="text-sm font-medium text-foreground flex-1 text-right ml-4" numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const isActive = status === "ACTIVE";
  return (
    <View
      className="self-start rounded-full px-3 py-1"
      style={{ backgroundColor: isActive ? "#DCFCE7" : "#FEF3C7" }}
    >
      <Text style={{ color: isActive ? colors.success : colors.warning, fontSize: 12, fontWeight: "600" }}>
        {status}
      </Text>
    </View>
  );
}

export default function StudentDetailScreen() {
  const params = useLocalSearchParams<{ id: string; name: string }>();
  const studentId = params.id ?? null;
  const { data, isLoading, error, refetch } = useStudentDetail(studentId);

  const activeAlloc = data?.allocations?.find((a) => a.status === "ACTIVE");

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      {isLoading && (
        <View className="flex-1 items-center justify-center py-20">
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {error && !isLoading && (
        <View className="p-8 items-center">
          <Text className="text-destructive text-sm">{(error as Error).message}</Text>
        </View>
      )}

      {data && !isLoading && (
        <>
          {/* Header card */}
          <View className="mx-4 mt-5 rounded-2xl border border-border bg-card p-5">
            <View className="items-start gap-3">
              <View>
                <Text className="text-xl font-bold text-foreground">{data.full_name}</Text>
                <View className="flex-row items-center gap-2 mt-1">
                  <Hash size={12} color={colors.mutedForeground} strokeWidth={1.8} />
                  <Text className="text-sm text-muted-foreground">{data.admission_number}</Text>
                </View>
              </View>
              <StatusBadge status={data.status} />
            </View>
          </View>

          {/* Contact details */}
          <View className="mx-4 mt-4 rounded-2xl border border-border bg-card px-5">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pt-4 pb-1">
              Contact
            </Text>
            <InfoRow label="Phone" value={data.phone} />
            <View className="flex-row justify-between py-3 border-b border-border">
              <Text className="text-sm text-muted-foreground">Enrolled</Text>
              <Text className="text-sm font-medium text-foreground">
                {new Date(data.created_at).toLocaleDateString("en-IN")}
              </Text>
            </View>
          </View>

          {/* Allocation */}
          {activeAlloc ? (
            <View className="mx-4 mt-4 rounded-2xl border border-border bg-card px-5">
              <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pt-4 pb-1">
                Current Allocation
              </Text>
              <View className="flex-row items-center gap-3 py-3 border-b border-border">
                <View className="h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
                  <Home size={14} color={colors.primary} strokeWidth={1.8} />
                </View>
                <View>
                  <Text className="text-sm font-medium text-foreground">
                    Room {activeAlloc.rooms?.room_number ?? "—"}
                    {activeAlloc.blocks?.name ? `, ${activeAlloc.blocks.name}` : ""}
                  </Text>
                  <Text className="text-xs text-muted-foreground">
                    Bed {activeAlloc.beds?.code ?? "—"}
                  </Text>
                </View>
              </View>
              {activeAlloc.start_date && (
                <View className="flex-row items-center gap-3 py-3 border-b border-border">
                  <View className="h-8 w-8 items-center justify-center rounded-xl bg-info/10">
                    <CalendarDays size={14} color={colors.info} strokeWidth={1.8} />
                  </View>
                  <View>
                    <Text className="text-sm text-muted-foreground">Start date</Text>
                    <Text className="text-sm font-medium text-foreground">
                      {new Date(activeAlloc.start_date).toLocaleDateString("en-IN")}
                    </Text>
                  </View>
                </View>
              )}
              <View className="flex-row items-center gap-3 py-3">
                <View className="h-8 w-8 items-center justify-center rounded-xl bg-success/10">
                  <BedDouble size={14} color={colors.success} strokeWidth={1.8} />
                </View>
                <View>
                  <Text className="text-sm text-muted-foreground">Status</Text>
                  <Text className="text-sm font-semibold" style={{ color: colors.success }}>
                    {activeAlloc.status}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View className="mx-4 mt-4 rounded-2xl border border-border bg-card p-5">
              <Text className="text-sm text-muted-foreground text-center">No active allocation.</Text>
            </View>
          )}

          {/* All allocations */}
          {(data.allocations?.length ?? 0) > 1 && (
            <View className="mx-4 mt-4 rounded-2xl border border-border bg-card px-5">
              <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pt-4 pb-1">
                Allocation History
              </Text>
              {data.allocations
                .filter((a) => a.status !== "ACTIVE")
                .map((a) => (
                  <View key={a.id} className="flex-row justify-between py-3 border-b border-border last:border-b-0">
                    <Text className="text-xs text-muted-foreground">
                      Room {a.rooms?.room_number ?? "—"}{a.blocks?.name ? `, ${a.blocks.name}` : ""}
                    </Text>
                    <Text className="text-xs text-muted-foreground">{a.status}</Text>
                  </View>
                ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}
