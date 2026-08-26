import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { ChevronRight, KeyRound, LogOut, UserRoundPen } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";
import type { AppThemePreference } from "@/theme/preference";

type Address = { line1?: string; city?: string; state?: string; pincode?: string };

function InfoField({ label, value }: { label: string; value?: string | null }) {
  return (
    <View className="min-w-[45%] flex-1 gap-1 py-2">
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text className="text-sm font-medium text-foreground">{value || "—"}</Text>
    </View>
  );
}

function Choice<T extends string>({
  value,
  selected,
  label,
  onPress,
}: {
  value: T;
  selected: T;
  label: string;
  onPress: (value: T) => void;
}) {
  const active = value === selected;
  return (
    <Pressable
      onPress={() => onPress(value)}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      className={`min-h-11 flex-1 items-center justify-center rounded-xl border px-2 ${
        active ? "border-primary bg-primary/10" : "border-border bg-background"
      }`}
    >
      <Text className={`text-sm font-medium ${active ? "text-primary" : "text-foreground"}`}>{label}</Text>
    </Pressable>
  );
}

export default function WardenProfileScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const { preference, setPreference } = useThemePreference();

  const profileQ = useQuery({
    queryKey: ["warden-profile", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId!).single();
      if (error) throw error;
      return data;
    },
  });

  const assignmentsQ = useQuery({
    queryKey: ["warden-assignments", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("role_assignments")
        .select("id, employee_id, property_id, block_id, granted_at, properties(name)")
        .eq("user_id", userId!)
        .eq("role", "WARDEN")
        .eq("is_active", true)
        .order("granted_at", { ascending: false });
      if (error) throw error;
      const blockIds = [...new Set((data ?? []).map((row) => row.block_id).filter(Boolean))] as string[];
      const blockNames = new Map<string, string>();
      if (blockIds.length) {
        const { data: blocks } = await supabase.from("blocks").select("id, name").in("id", blockIds);
        for (const block of blocks ?? []) blockNames.set(block.id, block.name);
      }
      return (data ?? []).map((row) => ({
        ...row,
        propertyName: (row.properties as { name?: string } | null)?.name ?? null,
        blockName: row.block_id ? blockNames.get(row.block_id) ?? null : null,
      }));
    },
  });

  const signOut = () => {
    Alert.alert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.signOut"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            await supabase.auth.signOut();
            queryClient.clear();
            router.replace("/login");
          })();
        },
      },
    ]);
  };

  const loading = profileQ.isLoading || assignmentsQ.isLoading;
  const profile = profileQ.data;
  const assignments = assignmentsQ.data ?? [];
  const primary = assignments[0];
  const properties = [...new Set(assignments.map((item) => item.propertyName).filter(Boolean))].join(", ");
  const blocks = [...new Set(assignments.map((item) => item.blockName).filter(Boolean))].join(", ");
  const address = (profile?.address ?? null) as Address | null;
  const addressText = address
    ? [address.line1, address.city, address.state, address.pincode].filter(Boolean).join(", ")
    : "";
  const initial = (profile?.preferred_name ?? profile?.full_name ?? "W").trim()[0]?.toUpperCase() ?? "W";

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.profile.title")} />
      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {!profile ? <Text className="text-center text-sm text-destructive">{t("warden.profile.loadError")}</Text> : null}
          {profile ? (
            <>
              <View className="mb-4 items-center rounded-2xl border border-border bg-card p-5">
                <View className="h-20 w-20 items-center justify-center rounded-full bg-primary/15">
                  <Text className="text-2xl font-bold text-primary">{initial}</Text>
                </View>
                <Text className="mt-3 text-lg font-bold text-foreground">{profile.full_name}</Text>
                <Text className="text-sm text-muted-foreground">{profile.email || profile.phone || "—"}</Text>
              </View>

              <View className="mb-4 rounded-2xl border border-border bg-card p-4">
                <Text className="mb-2 text-sm font-semibold text-foreground">{t("warden.profile.contactIdentity")}</Text>
                <View className="flex-row flex-wrap gap-x-3">
                  <InfoField label={t("warden.profile.employeeId")} value={primary?.employee_id} />
                  <InfoField label={t("warden.profile.role")} value={t("warden.profile.warden")} />
                  <InfoField label={t("warden.profile.phone")} value={profile.phone} />
                  <InfoField label={t("warden.profile.email")} value={profile.email} />
                  <InfoField label={t("warden.profile.property")} value={properties || t("warden.profile.allProperties")} />
                  <InfoField label={t("warden.profile.blocks")} value={blocks || t("warden.profile.allBlocks")} />
                  <InfoField label={t("warden.profile.emergencyName")} value={profile.emergency_contact_name} />
                  <InfoField label={t("warden.profile.emergencyNumber")} value={profile.emergency_contact_number} />
                </View>
              </View>

              <View className="mb-4 rounded-2xl border border-border bg-card p-4">
                <Text className="mb-2 text-sm font-semibold text-foreground">{t("warden.profile.additional")}</Text>
                <View className="flex-row flex-wrap gap-x-3">
                  <InfoField label={t("warden.profile.alternatePhone")} value={profile.alternate_phone} />
                  <InfoField label={t("warden.profile.dob")} value={profile.date_of_birth} />
                  <InfoField label={t("warden.profile.gender")} value={profile.gender} />
                  <InfoField label={t("warden.profile.bloodGroup")} value={profile.blood_group} />
                  <InfoField label={t("warden.profile.address")} value={addressText} />
                </View>
              </View>

              <View className="mb-4 gap-3 rounded-2xl border border-border bg-card p-4">
                <Text className="text-sm font-semibold text-foreground">{t("warden.profile.theme")}</Text>
                <View className="flex-row gap-2">
                  {(["light", "dark", "system"] as AppThemePreference[]).map((option) => (
                    <Choice
                      key={option}
                      value={option}
                      selected={preference}
                      label={t(`warden.profile.theme${option[0].toUpperCase()}${option.slice(1)}`)}
                      onPress={(next) => void setPreference(next)}
                    />
                  ))}
                </View>
                <Text className="mt-1 text-sm font-semibold text-foreground">{t("warden.profile.language")}</Text>
                <View className="flex-row gap-2">
                  <Choice value="en" selected={i18n.language.startsWith("hi") ? "hi" : "en"} label="English" onPress={(next) => void i18n.changeLanguage(next)} />
                  <Choice value="hi" selected={i18n.language.startsWith("hi") ? "hi" : "en"} label="हिन्दी" onPress={(next) => void i18n.changeLanguage(next)} />
                </View>
              </View>

              <View className="overflow-hidden rounded-2xl border border-border bg-card">
                {[
                  { label: t("warden.profile.edit"), icon: UserRoundPen, route: "/(warden)/profile-edit" as const },
                  { label: t("warden.profile.changePassword"), icon: KeyRound, route: "/(warden)/change-password" as const },
                ].map(({ label, icon: Icon, route }) => (
                  <Pressable key={route} onPress={() => router.push(route)} className="min-h-11 flex-row items-center gap-3 border-b border-border px-4 py-3">
                    <Icon size={18} color={colors.primary} />
                    <Text className="flex-1 text-sm font-medium text-foreground">{label}</Text>
                    <ChevronRight size={18} color={colors.mutedForeground} />
                  </Pressable>
                ))}
                <Pressable onPress={signOut} className="min-h-11 flex-row items-center gap-3 px-4 py-3">
                  <LogOut size={18} color={colors.destructive} />
                  <Text className="text-sm font-medium text-destructive">{t("common.signOut")}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
