import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {
  BadgeCheck,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  Shield,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { ProfilePhotoSheet } from "@/components/student/ProfilePhotoSheet";
import { WardenProfileSkeleton } from "@/components/warden/WardenSkeletons";
import { useAppToast } from "@/hooks/use-app-toast";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { goBackOrReplace } from "@/lib/navigation";
import { wardenTab } from "@/lib/routes";
import {
  avatarPublicUrl,
  uploadProfileAvatar,
} from "@/lib/student-profile";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";
import { LegalLinks } from "@/components/LegalLinks";
import type { AppThemePreference } from "@/theme/preference";

type Address = { line1?: string; city?: string; state?: string; pincode?: string };
type SectionKey = "contact" | "additional" | "security";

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
      <Text className={`text-sm font-medium ${active ? "text-primary" : "text-foreground"}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function MenuCard({
  icon: Icon,
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const colors = useThemeColors();

  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="min-h-11 flex-row items-center gap-3 px-4 py-3.5"
      >
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary/15">
          <Icon size={20} color={colors.primary} strokeWidth={2} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold text-foreground">{title}</Text>
          <Text className="mt-0.5 text-xs text-muted-foreground" numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {open ? (
          <ChevronDown size={18} color={colors.mutedForeground} strokeWidth={2} />
        ) : (
          <ChevronRight size={18} color={colors.mutedForeground} strokeWidth={2} />
        )}
      </Pressable>
      {open ? (
        <View className="border-t border-border px-4 pb-3 pt-1">{children}</View>
      ) : null}
    </View>
  );
}

export default function WardenProfileScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const colors = useThemeColors();
  const { show } = useAppToast();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const { preference, setPreference } = useThemePreference();
  const [openSection, setOpenSection] = useState<SectionKey | null>("contact");
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);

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

  const upload = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error(t("warden.profile.notAuthenticated"));

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error(t("student.profilePhotoPermission"));

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });
      if (result.canceled || !result.assets[0]) return null;

      return uploadProfileAvatar({ userId, asset: result.assets[0] });
    },
    onSuccess: (path) => {
      if (!path) return;
      void queryClient.invalidateQueries({ queryKey: ["warden-profile", userId] });
      void queryClient.invalidateQueries({ queryKey: ["warden-profile-initial", userId] });
      show({
        variant: "success",
        label: t("student.profilePhotoUpdated"),
      });
    },
    onError: (error) =>
      show({
        variant: "danger",
        label: t("common.error"),
        description:
          error instanceof Error ? error.message : t("student.profilePhotoUploadFailed"),
      }),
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

  const toggleSection = (key: SectionKey) => {
    setOpenSection((current) => (current === key ? null : key));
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
  const language = i18n.language.startsWith("hi") ? "hi" : "en";
  const avatarUri = avatarPublicUrl(
    (profile as { avatar_path?: string | null } | undefined)?.avatar_path,
  );

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-start border-b border-border/80 bg-background px-2 pb-3 pt-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => goBackOrReplace(wardenTab.brief)}
          className="h-11 w-11 items-center justify-center"
          hitSlop={8}
        >
          <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
        </Pressable>
        <View className="min-w-0 flex-1 pt-1.5 pr-3">
          <Text className="text-2xl font-bold tracking-tight text-foreground">
            {t("warden.profile.title")}
          </Text>
          <Text className="mt-0.5 text-sm text-muted-foreground">
            {t("warden.profile.subtitle")}
          </Text>
        </View>
      </View>

      {loading ? (
        <WardenProfileSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {!profile ? (
            <Text className="text-center text-sm text-destructive">
              {t("warden.profile.loadError")}
            </Text>
          ) : null}

          {profile ? (
            <>
              <View className="mb-4 rounded-3xl border border-border bg-card p-4">
                <View className="flex-row items-start gap-3">
                  <View className="relative">
                    <Pressable
                      onPress={() => setPhotoSheetOpen(true)}
                      accessibilityRole="button"
                      accessibilityLabel={t("student.profileChangePhoto")}
                      disabled={upload.isPending}
                      className="h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-primary/10"
                    >
                      {avatarUri ? (
                        <Image
                          source={{ uri: avatarUri }}
                          className="h-20 w-20"
                          resizeMode="cover"
                          accessibilityIgnoresInvertColors
                        />
                      ) : (
                        <Text className="text-2xl font-bold text-primary">{initial}</Text>
                      )}
                      {upload.isPending ? (
                        <View className="absolute inset-0 items-center justify-center bg-black/25">
                          <ActivityIndicator color={colors.primary} />
                        </View>
                      ) : null}
                    </Pressable>
                    <Pressable
                      onPress={() => setPhotoSheetOpen(true)}
                      accessibilityRole="button"
                      accessibilityLabel={t("student.profileChangePhoto")}
                      hitSlop={8}
                      disabled={upload.isPending}
                      className="absolute -bottom-0.5 -right-0.5 h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-primary"
                    >
                      <Camera size={13} color={colors.primaryForeground} strokeWidth={2.2} />
                    </Pressable>
                  </View>

                  <View className="min-w-0 flex-1">
                    <View className="flex-row items-start gap-2">
                      <View className="min-w-0 flex-1">
                        <Text className="text-lg font-bold text-foreground" numberOfLines={2}>
                          {profile.full_name}
                        </Text>
                        <Text className="mt-0.5 text-sm font-medium text-primary">
                          {t("warden.profile.warden")}
                        </Text>
                        <View className="mt-2 flex-row items-center gap-1.5">
                          <Mail size={13} color={colors.mutedForeground} strokeWidth={2} />
                          <Text
                            className="min-w-0 flex-1 text-xs text-muted-foreground"
                            numberOfLines={1}
                          >
                            {profile.email || profile.phone || "—"}
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        onPress={() => router.push("/(warden)/profile-edit")}
                        accessibilityRole="button"
                        accessibilityLabel={t("warden.profile.edit")}
                        className="min-h-9 flex-row items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5"
                      >
                        <Pencil size={12} color={colors.primary} strokeWidth={2} />
                        <Text className="text-xs font-semibold text-primary">
                          {t("warden.profile.edit")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>

              <View className="gap-3">
                <MenuCard
                  icon={BadgeCheck}
                  title={t("warden.profile.contactIdentity")}
                  subtitle={t("warden.profile.contactIdentityHint")}
                  open={openSection === "contact"}
                  onToggle={() => toggleSection("contact")}
                >
                  <View className="flex-row flex-wrap gap-x-3">
                    <InfoField label={t("warden.profile.employeeId")} value={primary?.employee_id} />
                    <InfoField label={t("warden.profile.role")} value={t("warden.profile.warden")} />
                    <InfoField label={t("warden.profile.phone")} value={profile.phone} />
                    <InfoField label={t("warden.profile.email")} value={profile.email} />
                    <InfoField
                      label={t("warden.profile.property")}
                      value={properties || t("warden.profile.allProperties")}
                    />
                    <InfoField
                      label={t("warden.profile.blocks")}
                      value={blocks || t("warden.profile.allBlocks")}
                    />
                    <InfoField
                      label={t("warden.profile.emergencyName")}
                      value={profile.emergency_contact_name}
                    />
                    <InfoField
                      label={t("warden.profile.emergencyNumber")}
                      value={profile.emergency_contact_number}
                    />
                  </View>
                </MenuCard>

                <MenuCard
                  icon={FileText}
                  title={t("warden.profile.additional")}
                  subtitle={t("warden.profile.additionalHint")}
                  open={openSection === "additional"}
                  onToggle={() => toggleSection("additional")}
                >
                  <View className="flex-row flex-wrap gap-x-3">
                    <InfoField
                      label={t("warden.profile.alternatePhone")}
                      value={profile.alternate_phone}
                    />
                    <InfoField label={t("warden.profile.dob")} value={profile.date_of_birth} />
                    <InfoField label={t("warden.profile.gender")} value={profile.gender} />
                    <InfoField label={t("warden.profile.bloodGroup")} value={profile.blood_group} />
                    <InfoField label={t("warden.profile.address")} value={addressText} />
                  </View>
                </MenuCard>

                <MenuCard
                  icon={Shield}
                  title={t("warden.profile.accountSecurity")}
                  subtitle={t("warden.profile.accountSecurityHint")}
                  open={openSection === "security"}
                  onToggle={() => toggleSection("security")}
                >
                  <Pressable
                    onPress={() => router.push("/(warden)/change-password")}
                    accessibilityRole="button"
                    className="mb-3 min-h-11 flex-row items-center gap-3 rounded-xl border border-border bg-background px-3"
                  >
                    <View className="h-9 w-9 items-center justify-center rounded-lg bg-primary/15">
                      <KeyRound size={16} color={colors.primary} strokeWidth={2} />
                    </View>
                    <Text className="flex-1 text-sm font-medium text-foreground">
                      {t("warden.profile.changePassword")}
                    </Text>
                    <ChevronRight size={18} color={colors.mutedForeground} />
                  </Pressable>

                  <Text className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("warden.profile.theme")}
                  </Text>
                  <View className="mb-3 flex-row gap-2">
                    {(["light", "dark", "system"] as AppThemePreference[]).map((option) => (
                      <Choice
                        key={option}
                        value={option}
                        selected={preference}
                        label={t(
                          `warden.profile.theme${option[0].toUpperCase()}${option.slice(1)}`,
                        )}
                        onPress={(next) => void setPreference(next)}
                      />
                    ))}
                  </View>

                  <Text className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("warden.profile.language")}
                  </Text>
                  <View className="flex-row gap-2">
                    <Choice
                      value="en"
                      selected={language}
                      label="English"
                      onPress={(next) => void i18n.changeLanguage(next)}
                    />
                    <Choice
                      value="hi"
                      selected={language}
                      label="हिन्दी"
                      onPress={(next) => void i18n.changeLanguage(next)}
                    />
                  </View>
                </MenuCard>
              </View>

              <View className="mt-5">
                <LegalLinks />
              </View>

              <Pressable
                onPress={signOut}
                accessibilityRole="button"
                className="mt-5 min-h-11 flex-row items-center justify-center gap-2 px-4 py-3.5"
              >
                <LogOut size={18} color={colors.destructive} strokeWidth={2} />
                <Text className="text-sm font-semibold text-destructive">
                  {t("common.signOut")}
                </Text>
              </Pressable>
            </>
          ) : null}
        </ScrollView>
      )}

      <ProfilePhotoSheet
        isOpen={photoSheetOpen}
        onOpenChange={setPhotoSheetOpen}
        onPickGallery={() => upload.mutate()}
        picking={upload.isPending}
      />
    </View>
  );
}
