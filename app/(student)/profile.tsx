/**
 * Student Profile — one identity+personal card, one stay-details card.
 * Light layout matches the Hostylia profile reference.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  GraduationCap,
  IdCard,
  Languages,
  LogOut,
  Mail,
  Pencil,
  Phone,
  UserRound,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { AvatarCompletionRing } from "@/components/student/AvatarCompletionRing";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import {
  avatarPublicUrl,
  formatDisplayPhone,
  stayRoomLabel,
  studentProfileCompletion,
  uploadStudentAvatar,
} from "@/lib/student-profile";
import { useStudentSelf } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

const CARD_STYLE = {
  borderCurve: "continuous" as const,
  boxShadow: "0 4px 16px rgba(10, 20, 30, 0.06)",
};

function formatGender(
  value: string | null | undefined,
  t: (k: string) => string,
) {
  if (!value) return "—";
  if (value === "MALE") return t("student.profileGenderMale");
  if (value === "FEMALE") return t("student.profileGenderFemale");
  if (value === "OTHER") return t("student.profileGenderOther");
  return value;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function initialsFrom(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
}

function GridCell({
  icon,
  label,
  value,
  divider,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  divider?: boolean;
}) {
  return (
    <View
      className={`min-w-0 flex-1 gap-1.5 px-4 py-3.5 ${divider ? "border-r border-border" : ""}`}
    >
      <View className="h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
        {icon}
      </View>
      <Text className="text-[11px] text-muted-foreground">{label}</Text>
      <Text className="text-sm font-semibold text-foreground" numberOfLines={2}>
        {value || "—"}
      </Text>
    </View>
  );
}

function TwoByTwo({
  topLeft,
  topRight,
  bottomLeft,
  bottomRight,
}: {
  topLeft: React.ReactNode;
  topRight: React.ReactNode;
  bottomLeft: React.ReactNode;
  bottomRight: React.ReactNode;
}) {
  return (
    <View>
      <View className="flex-row">
        {topLeft}
        {topRight}
      </View>
      <View className="h-px bg-border" />
      <View className="flex-row">
        {bottomLeft}
        {bottomRight}
      </View>
    </View>
  );
}

export default function StudentProfileScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const lang = i18n.language.startsWith("hi") ? "hi" : "en";
  const completion = studentProfileCompletion(s ?? null);
  const room = stayRoomLabel(s ?? null);
  const icon = { size: 15, color: colors.primary, strokeWidth: 1.8 } as const;

  const upload = useMutation({
    mutationFn: async (source: "camera" | "library") => {
      if (!s) throw new Error(t("student.profileEditMissing"));
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error(t("student.profileEditMissing"));

      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
          throw new Error(t("student.profilePhotoPermission"));
      } else {
        const permission =
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted)
          throw new Error(t("student.profilePhotoPermission"));
      }

      const picker =
        source === "camera"
          ? ImagePicker.launchCameraAsync
          : ImagePicker.launchImageLibraryAsync;
      const result = await picker({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets[0]) return null;

      return uploadStudentAvatar({
        userId,
        studentId: s.id,
        asset: result.assets[0],
      });
    },
    onSuccess: (path) => {
      if (!path) return;
      void queryClient.invalidateQueries({ queryKey: ["student-self"] });
    },
    onError: (error) =>
      Alert.alert(
        t("common.error"),
        error instanceof Error
          ? error.message
          : t("student.profilePhotoUploadFailed"),
      ),
  });

  function setLang(next: "en" | "hi") {
    void i18n.changeLanguage(next);
  }

  function onChangePhoto() {
    Alert.alert(t("student.profileChangePhoto"), undefined, [
      {
        text: t("student.profileTakePhoto"),
        onPress: () => upload.mutate("camera"),
      },
      {
        text: t("student.profileChoosePhoto"),
        onPress: () => upload.mutate("library"),
      },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }

  function onSignOut() {
    Alert.alert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("student.profileSignOut"),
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
  }

  function goEdit() {
    router.push("/(student)/profile-edit");
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <View className="h-12 flex-row items-center px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(student)/home")
          }
          className="h-11 w-11 items-center justify-center"
          hitSlop={8}
        >
          <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
        </Pressable>
        <Text
          className="flex-1 text-center text-xl font-bold text-foreground"
          style={{ fontFamily: fontDisplay }}
        >
          {t("student.profile")}
        </Text>
        <View className="mr-1 flex-row overflow-hidden rounded-full border border-border">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: lang === "en" }}
            accessibilityLabel={t("student.profileEnglish")}
            onPress={() => setLang("en")}
            className={`h-8 w-8 items-center justify-center ${lang === "en" ? "bg-primary" : "bg-card"}`}
          >
            <Text
              className={`text-xs font-bold ${lang === "en" ? "text-primary-foreground" : "text-muted-foreground"}`}
            >
              A
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: lang === "hi" }}
            accessibilityLabel={t("student.profileHindi")}
            onPress={() => setLang("hi")}
            className={`h-8 w-8 items-center justify-center ${lang === "hi" ? "bg-primary" : "bg-card"}`}
          >
            <Text
              className={`text-xs font-bold ${lang === "hi" ? "text-primary-foreground" : "text-muted-foreground"}`}
            >
              अ
            </Text>
          </Pressable>
        </View>
      </View>

      {student.isLoading ? (
        <View className="items-center py-16">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <View className="gap-4 px-4 pt-1">
          <View
            className="overflow-hidden rounded-[20px] border border-border bg-card"
            style={CARD_STYLE}
          >
            <View className="flex-row items-start gap-3 p-4">
              <AvatarCompletionRing
                percent={completion.percent}
                uri={avatarPublicUrl(s?.photo_path)}
                initials={initialsFrom(s?.full_name)}
                uploading={upload.isPending}
                onPressCamera={onChangePhoto}
                cameraLabel={t("student.profileChangePhoto")}
                completionLabel={t("student.profileCompletionA11y", {
                  percent: completion.percent,
                  filled: completion.filled,
                  total: completion.total,
                })}
              />
              <View className="min-w-0 flex-1">
                <View className="flex-row items-start gap-2">
                  <View className="min-w-0 flex-1">
                    <Text
                      className="text-[22px] font-bold leading-7 text-foreground"
                      numberOfLines={2}
                    >
                      {s?.full_name?.trim() || t("student.profileName")}
                    </Text>
                    <Text className="mt-0.5 text-sm text-muted-foreground">
                      {t("student.profileRole")}
                    </Text>
                    {s?.property_name ? (
                      <View className="mt-2 self-start rounded-full bg-primary/10 px-2.5 py-1">
                        <Text
                          className="text-[11px] font-semibold text-primary"
                          numberOfLines={1}
                        >
                          {s.property_name}
                        </Text>
                      </View>
                    ) : null}
                    <Text className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                      {t("student.profileCompletionLabel", {
                        percent: completion.percent,
                      })}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    onPress={goEdit}
                    className="min-h-9 flex-row items-center gap-1 rounded-xl border border-primary px-2.5"
                  >
                    <Pencil size={12} color={colors.primary} strokeWidth={2} />
                    <Text className="text-xs font-semibold text-primary">
                      {t("student.profileEdit")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>

            <View className="mx-4 h-px bg-border" />

            <TwoByTwo
              topLeft={
                <GridCell
                  icon={<Phone {...icon} />}
                  label={t("student.profilePhone")}
                  value={formatDisplayPhone(s?.phone)}
                  divider
                />
              }
              topRight={
                <GridCell
                  icon={<Mail {...icon} />}
                  label={t("student.profileEmail")}
                  value={s?.email ?? "—"}
                />
              }
              bottomLeft={
                <GridCell
                  icon={<UserRound {...icon} />}
                  label={t("student.profileGender")}
                  value={formatGender(s?.gender, t)}
                  divider
                />
              }
              bottomRight={
                <GridCell
                  icon={<Calendar {...icon} />}
                  label={t("student.profileDob")}
                  value={formatDate(s?.date_of_birth)}
                />
              }
            />
          </View>

          <View
            className="overflow-hidden rounded-[20px] border border-border bg-card"
            style={CARD_STYLE}
          >
            <TwoByTwo
              topLeft={
                <GridCell
                  icon={<DoorOpen {...icon} />}
                  label={t("student.profileRoom")}
                  value={room.title}
                  divider
                />
              }
              topRight={
                <GridCell
                  icon={<Building2 {...icon} />}
                  label={t("student.profileProperty")}
                  value={s?.property_name ?? "—"}
                />
              }
              bottomLeft={
                <GridCell
                  icon={<IdCard {...icon} />}
                  label={t("student.profileAdmission")}
                  value={s?.admission_number ?? "—"}
                  divider
                />
              }
              bottomRight={
                <GridCell
                  icon={<GraduationCap {...icon} />}
                  label={t("student.profileInstitute")}
                  value={s?.academic_institute ?? "—"}
                />
              }
            />
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={onSignOut}
            className="flex-row items-center gap-3 rounded-[20px] border border-border bg-card px-4 py-3.5 active:opacity-80"
            style={CARD_STYLE}
          >
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-destructive/10">
              <LogOut size={18} color={colors.destructive} strokeWidth={1.8} />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-semibold text-destructive">
                {t("student.profileSignOut")}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {t("student.profileLogoutHint")}
              </Text>
            </View>
            <ChevronRight
              size={16}
              color={colors.mutedForeground}
              strokeWidth={1.8}
            />
          </Pressable>

          <Text className="mt-1 text-center text-xs text-muted-foreground">
            {t("student.profileVersion")}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}
