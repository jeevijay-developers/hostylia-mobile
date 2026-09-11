/**
 * Student Profile — one identity+personal card, one stay-details card.
 * HeroUI Native Card / Button / Chip / Typography for Hostylia consistency.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  Button,
  Card,
  Chip,
  Separator,
  Spinner,
  Typography,
} from "heroui-native";
import * as ImagePicker from "expo-image-picker";
import {
  Building2,
  Calendar,
  ChevronLeft,
  DoorOpen,
  GraduationCap,
  IdCard,
  LogOut,
  Mail,
  Pencil,
  Phone,
  UserRound,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { AvatarCompletionRing } from "@/components/student/AvatarCompletionRing";
import { ProfilePhotoSheet } from "@/components/student/ProfilePhotoSheet";
import { SignOutDialog } from "@/components/student/SignOutDialog";
import { useAppToast } from "@/hooks/use-app-toast";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import {
  avatarPublicUrl,
  formatDisplayPhone,
  stayRoomLabel,
  studentProfileCompletion,
  uploadStudentAvatar,
} from "@/lib/student-profile";
import { useStudentSelf } from "@/lib/student-queries";
import { goBackOrReplace } from "@/lib/navigation";
import { studentTab } from "@/lib/routes";
import { supabase } from "@/lib/supabase";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";
import { LegalLinks } from "@/components/LegalLinks";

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
      <View className="h-8 w-8 items-center justify-center rounded-lg bg-accent/10">
        {icon}
      </View>
      <Typography type="body-xs" color="muted">
        {label}
      </Typography>
      <Typography type="body-sm" weight="semibold" numberOfLines={2}>
        {value || "—"}
      </Typography>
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
      <Separator />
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
  const { show } = useAppToast();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const lang = i18n.language.startsWith("hi") ? "hi" : "en";
  const completion = studentProfileCompletion(s ?? null);
  const room = stayRoomLabel(s ?? null);
  const icon = { size: 15, color: colors.primary, strokeWidth: 1.8 } as const;
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const upload = useMutation({
    mutationFn: async () => {
      if (!s) throw new Error(t("student.profileEditMissing"));
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error(t("student.profileEditMissing"));

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted)
        throw new Error(t("student.profilePhotoPermission"));

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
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
          error instanceof Error
            ? error.message
            : t("student.profilePhotoUploadFailed"),
      }),
  });

  function setLang(next: "en" | "hi") {
    void i18n.changeLanguage(next);
  }

  function onChangePhoto() {
    setPhotoSheetOpen(true);
  }

  async function onConfirmSignOut() {
    setSigningOut(true);
    try {
      await supabase.auth.signOut();
      queryClient.clear();
      setSignOutOpen(false);
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <View className="h-12 flex-row items-center px-2">
        <Button
          isIconOnly
          variant="ghost"
          size="md"
          onPress={() => goBackOrReplace(studentTab.home)}
          accessibilityLabel={t("common.back")}
        >
          <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
        </Button>
        <Typography
          type="h4"
          className="flex-1 text-center"
          style={{ fontFamily: fontDisplay }}
        >
          {t("student.profile")}
        </Typography>
        <View className="mr-1 flex-row overflow-hidden rounded-full border border-border">
          <Button
            size="sm"
            variant={lang === "en" ? "primary" : "ghost"}
            className="h-9 min-w-19 rounded-none px-3"
            onPress={() => setLang("en")}
            accessibilityLabel={t("student.profileEnglish")}
          >
            <Button.Label className="text-xs">English</Button.Label>
          </Button>
          <Button
            size="sm"
            variant={lang === "hi" ? "primary" : "ghost"}
            className="h-9 min-w-17 rounded-none px-3"
            onPress={() => setLang("hi")}
            accessibilityLabel={t("student.profileHindi")}
          >
            <Button.Label className="text-xs">हिंदी</Button.Label>
          </Button>
        </View>
      </View>

      {student.isLoading ? (
        <View className="items-center py-16">
          <Spinner size="lg" color={colors.primary} />
        </View>
      ) : (
        <View className="gap-4 px-4 pt-1">
          <Card>
            <Card.Body className="gap-0 p-0">
              <View className="flex-row items-start gap-3 p-4">
                <AvatarCompletionRing
                  percent={completion.percent}
                  uri={avatarPublicUrl(s?.photo_path)}
                  initials={initialsFrom(s?.full_name)}
                  uploading={upload.isPending}
                  onPressAvatar={onChangePhoto}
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
                      <Typography type="h4" numberOfLines={2}>
                        {s?.full_name?.trim() || t("student.profileName")}
                      </Typography>
                      <Typography
                        type="body-sm"
                        color="muted"
                        className="mt-0.5"
                      >
                        {t("student.profileRole")}
                      </Typography>
                      {s?.property_name ? (
                        <Chip
                          size="sm"
                          variant="soft"
                          color="accent"
                          className="mt-2 self-start"
                        >
                          <Chip.Label>{s.property_name}</Chip.Label>
                        </Chip>
                      ) : null}
                      <Typography
                        type="body-xs"
                        color="muted"
                        className="mt-1.5"
                      >
                        {t("student.profileCompletionLabel", {
                          percent: completion.percent,
                        })}
                      </Typography>
                    </View>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => router.push("/(student)/profile-edit")}
                    >
                      <Pencil
                        size={12}
                        color={colors.primary}
                        strokeWidth={2}
                      />
                      <Button.Label>{t("student.profileEdit")}</Button.Label>
                    </Button>
                  </View>
                </View>
              </View>

              <Separator className="mx-4" />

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
            </Card.Body>
          </Card>

          <Card>
            <Card.Body className="p-0">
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
            </Card.Body>
          </Card>

          <LegalLinks />

          <Button
            variant="ghost"
            className="w-full"
            onPress={() => setSignOutOpen(true)}
          >
            <LogOut size={16} color={colors.destructive} strokeWidth={1.8} />
            <Button.Label className="text-danger">
              {t("student.profileSignOut")}
            </Button.Label>
          </Button>

          <Typography type="body-xs" color="muted" className="mt-1 text-center">
            {t("student.profileVersion")}
          </Typography>
        </View>
      )}

      <ProfilePhotoSheet
        isOpen={photoSheetOpen}
        onOpenChange={setPhotoSheetOpen}
        onPickGallery={() => upload.mutate()}
        picking={upload.isPending}
      />

      <SignOutDialog
        isOpen={signOutOpen}
        onOpenChange={setSignOutOpen}
        onConfirm={() => void onConfirmSignOut()}
        confirming={signingOut}
      />
    </ScrollView>
  );
}
