/**
 * Staff Profile (web /warden/profile, /admin/profile, /accountant/profile):
 * header card with the photo (view / gallery / camera), name, role and
 * contact; "Contact & identity" (employee ID, role, phone, email, assigned
 * property, and for a Warden the blocks and emergency contact), "Additional
 * details" (alternate phone, DOB, gender, blood group; Admin / Accountant:
 * the emergency contact; Warden / Accountant: the address) and "Sign-in &
 * account" (web WardenAccountCard / admin "Account & Security" / accountant
 * "Sign-in & Account": login email + Verified, last login, account status).
 * Edit opens the role's form; password, theme and language live in the
 * Profile & Settings sheet. Pull to refresh; skeleton / error states.
 */
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  Camera,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Clock,
  Droplet,
  Eye,
  FileText,
  IdCard,
  ImageIcon,
  LayoutGrid,
  Mail,
  MapPin,
  Pencil,
  Phone,
  PhoneCall,
  ShieldCheck,
  User,
  UserCog,
  UserRound,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Linking, View } from "react-native";

import { Button, Card, EmptyState, Screen, Sheet, Skeleton, Text, TonePill, useNotify } from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { formatProfileAddress, telHref } from "@/features/profile/model";
import { InfoRows, ProfileAvatar, ProfilePhotoViewer, ProfileSectionCard, type InfoItem } from "@/features/profile/components";
import { useFormatters } from "@/lib/format";
import { accountantStack, adminStack, wardenStack } from "@/lib/routes";
import type { ProfileRole } from "@/schemas/staff-profile";
import { useChangeStaffPhoto } from "./mutations";
import { staffProfileErrorKey, useStaffAssignments, useStaffProfile, useStaffSignInAccount } from "./queries";

function ProfileSkeleton({ label }: { label: string }) {
  return (
    <View className="gap-4" accessible accessibilityLabel={label}>
      <Card className="flex-row items-center gap-4">
        <Skeleton className="h-20 w-20 rounded-full" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-5 w-40 rounded-md" />
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-4 w-48 rounded-md" />
        </View>
      </Card>
      {[0, 1].map((i) => (
        <Card key={i} className="gap-3">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
          <Skeleton className="h-4 w-2/3 rounded-md" />
        </Card>
      ))}
    </View>
  );
}

export interface StaffProfileScreenProps {
  role: ProfileRole;
  tenantId: string | null;
  propertyId: string | null;
}

/** The role's edit form, pushed on the same outer Stack. */
export function staffProfileEditHref(role: ProfileRole) {
  if (role === "HOSTEL_ADMIN") return adminStack.profileEdit;
  if (role === "ACCOUNTANT") return accountantStack.profileEdit;
  return wardenStack.profileEdit;
}

/** The role's profile screen (the edit form returns here). */
export function staffProfileHref(role: ProfileRole) {
  if (role === "HOSTEL_ADMIN") return adminStack.profile;
  if (role === "ACCOUNTANT") return accountantStack.profile;
  return wardenStack.profile;
}

export function StaffProfileScreen({ role, tenantId, propertyId }: StaffProfileScreenProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const dateFmt = useFormatters("UTC");
  const { userId } = useWorkspace();
  const scope = { tenantId, propertyId, userId };
  const profileQ = useStaffProfile(scope);
  const assignmentsQ = useStaffAssignments(scope, role);
  const isWarden = role === "WARDEN";
  const roleLabel = isWarden ? t("warden.profile.warden") : t(`auth.workspace.role.${role}`);
  const accountQ = useStaffSignInAccount(scope);
  const timeFmt = useFormatters();
  const changePhoto = useChangeStaffPhoto(scope);
  const [isPhotoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [isViewerOpen, setViewerOpen] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const onRefresh = () => {
    setPullRefreshing(true);
    void Promise.all([profileQ.refetch(), assignmentsQ.refetch(), accountQ.refetch()]).finally(() =>
      setPullRefreshing(false),
    );
  };

  const open = (url: string | null, failKey: string) => {
    if (!url) return;
    Linking.openURL(url).catch(() => notify.error(t(failKey)));
  };

  /** Camera access: ask when the OS still can; once blocked, offer Settings (like the gate scanner). */
  const ensureCamera = async (): Promise<boolean> => {
    const current = await ImagePicker.getCameraPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) {
      Alert.alert(t("profile.photo.cameraDenied"), undefined, [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("profile.photo.openSettings"), onPress: () => void Linking.openSettings() },
      ]);
      return false;
    }
    const asked = await ImagePicker.requestCameraPermissionsAsync();
    if (!asked.granted) notify.warning(t("profile.photo.cameraDenied"));
    return asked.granted;
  };

  const pickPhoto = async (source: "library" | "camera") => {
    setPhotoSheetOpen(false);
    // The library uses the system picker, which needs no permission (iOS 14+,
    // Android photo picker). Asking for it would request the storage
    // permissions app.config blocks on Android 10-12 and fail silently.
    if (source === "camera" && !(await ensureCamera())) return;
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : (result.assets[0] ?? null);
    if (!asset) return;
    changePhoto.mutate(asset, {
      onSuccess: () => notify.success(t("profile.photo.saved")),
      onError: (error) => notify.error(t(staffProfileErrorKey(error, "profile.photo.uploadFailed"))),
    });
  };

  const profile = profileQ.data;
  const assignments = assignmentsQ.data ?? [];

  if (profileQ.isLoading) {
    return (
      <Screen bottomInset="safe">
        <ProfileSkeleton label={t("common.loading")} />
      </Screen>
    );
  }
  if (!profile) {
    return (
      <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
        <Card padded={false}>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t(staffProfileErrorKey(profileQ.error, "staffProfile.errors.load"))}
            action={{ label: t("common.retry"), onPress: () => void profileQ.refetch() }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const name = profile.fullName;
  const employeeId = assignments.find((a) => a.employeeId)?.employeeId ?? null;
  const properties = [...new Set(assignments.map((a) => a.propertyName).filter((v): v is string => !!v))].join(", ");
  const isPropertyWide = assignments.length === 0 || assignments.some((a) => a.isPropertyWide);
  const blocks = [...new Set(assignments.map((a) => a.blockName).filter((v): v is string => !!v))].join(", ");
  const phoneHref = telHref(profile.phone);
  const emergencyHref = telHref(profile.emergencyContactNumber);
  const altHref = telHref(profile.alternatePhone);
  const callHint = t("staffProfile.callHint");

  const emergencyItems: InfoItem[] = [
    { key: "emergencyName", icon: UserRound, label: t("warden.profile.emergencyName"), value: profile.emergencyContactName },
    {
      key: "emergencyNumber",
      icon: PhoneCall,
      label: t("warden.profile.emergencyNumber"),
      value: profile.emergencyContactNumber,
      onPress: emergencyHref ? () => open(emergencyHref, "staffProfile.errors.callFailed") : undefined,
      accessibilityHint: callHint,
    },
  ];
  const contact: InfoItem[] = [
    { key: "employeeId", icon: IdCard, label: t("warden.profile.employeeId"), value: employeeId },
    { key: "role", icon: ShieldCheck, label: t("warden.profile.role"), value: roleLabel },
    {
      key: "phone",
      icon: Phone,
      label: t("warden.profile.phone"),
      value: profile.phone,
      onPress: phoneHref ? () => open(phoneHref, "staffProfile.errors.callFailed") : undefined,
      accessibilityHint: callHint,
    },
    {
      key: "email",
      icon: Mail,
      label: t("warden.profile.email"),
      value: profile.email,
      onPress: profile.email ? () => open(`mailto:${profile.email}`, "staffProfile.errors.mailFailed") : undefined,
      accessibilityHint: t("staffProfile.mailHint"),
    },
    {
      key: "property",
      icon: Building2,
      label: t("warden.profile.property"),
      value: assignmentsQ.isError ? t("staffProfile.errors.assignments") : properties || t("warden.profile.allProperties"),
    },
    // Blocks and the emergency contact sit here for a Warden only (web WardenProfile).
    ...(isWarden
      ? [
          {
            key: "blocks",
            icon: LayoutGrid,
            label: t("warden.profile.blocks"),
            value: assignmentsQ.isError ? null : isPropertyWide || !blocks ? t("warden.profile.allBlocks") : blocks,
          },
          ...emergencyItems,
        ]
      : []),
  ];

  const gender = profile.gender && ["MALE", "FEMALE", "OTHER"].includes(profile.gender) ? t(`profile.gender.${profile.gender}`) : profile.gender;
  const additional: InfoItem[] = [
    {
      key: "alternatePhone",
      icon: Phone,
      label: t("warden.profile.alternatePhone"),
      value: profile.alternatePhone,
      onPress: altHref ? () => open(altHref, "staffProfile.errors.callFailed") : undefined,
      accessibilityHint: callHint,
    },
    { key: "dob", icon: CalendarDays, label: t("warden.profile.dob"), value: profile.dateOfBirth ? dateFmt.date(profile.dateOfBirth) : null },
    { key: "gender", icon: User, label: t("warden.profile.gender"), value: gender },
    { key: "bloodGroup", icon: Droplet, label: t("warden.profile.bloodGroup"), value: profile.bloodGroup },
    // Admin / Accountant: the emergency contact is an additional detail (web).
    ...(isWarden ? [] : emergencyItems),
    // The Hostel Admin's web profile has no address.
    ...(role === "HOSTEL_ADMIN"
      ? []
      : [{ key: "address", icon: MapPin, label: t("warden.profile.address"), value: formatProfileAddress(profile.address) }]),
  ];

  // Web WardenAccountCard: the login email (auth user), else profiles.email as plain "Email".
  const account = accountQ.data;
  const isLoginEmail = !!account?.authEmail;
  const shownEmail = account?.authEmail || profile.email;
  const verifiedLabel = t("staffProfile.account.verified");
  // Web identity.isActive: unknown when the assignment lookup failed with nothing to show.
  // The assignments read returns active rows only, so a known account is Active.
  const isStatusKnown = !(assignmentsQ.isError && assignments.length === 0);
  const statusLabel = isStatusKnown ? t("staffProfile.account.active") : t("staffProfile.account.unavailable");
  const accountItems: InfoItem[] = [
    {
      key: "loginEmail",
      icon: Mail,
      label: isLoginEmail || accountQ.isLoading ? t("staffProfile.account.loginEmail") : t("warden.profile.email"),
      value: accountQ.isLoading ? t("common.loading") : shownEmail,
      trailing:
        isLoginEmail && account?.isEmailVerified ? (
          <TonePill tone="success" icon={CircleCheck} label={verifiedLabel} size="sm" />
        ) : undefined,
      trailingA11y: isLoginEmail && account?.isEmailVerified ? verifiedLabel : undefined,
    },
    {
      key: "lastLogin",
      icon: Clock,
      label: t("staffProfile.account.lastLogin"),
      value: accountQ.isLoading
        ? t("common.loading")
        : accountQ.isError
          ? t("staffProfile.account.unavailable")
          : account?.lastSignInAt
            ? timeFmt.dateTime(account.lastSignInAt)
            : null,
    },
    {
      key: "status",
      icon: ShieldCheck,
      label: t("staffProfile.account.status"),
      value: assignmentsQ.isLoading ? (
        t("common.loading")
      ) : (
        <TonePill
          tone={isStatusKnown ? "success" : "neutral"}
          icon={isStatusKnown ? CircleCheck : CircleHelp}
          label={statusLabel}
          size="sm"
        />
      ),
      a11yValue: assignmentsQ.isLoading ? t("common.loading") : statusLabel,
    },
  ];

  return (
    <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
      <Card className="gap-4">
        <View className="flex-row items-center gap-4">
          <ProfileAvatar name={name} path={profile.avatarPath} isBusy={changePhoto.isPending} onPress={() => setPhotoSheetOpen(true)} />
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="title3" numberOfLines={2} accessibilityRole="header">
              {name}
            </Text>
            <View className="flex-row">
              <TonePill tone="brand" icon={BadgeCheck} label={roleLabel} size="sm" />
            </View>
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {profile.email || profile.phone || t("profile.notAdded")}
            </Text>
          </View>
        </View>
        <Button label={t("warden.profile.edit")} icon={Pencil} variant="secondary" isFullWidth onPress={() => router.push(staffProfileEditHref(role))} />
      </Card>

      <ProfileSectionCard icon={BadgeCheck} title={t("warden.profile.contactIdentity")} summary={t("warden.profile.contactIdentityHint")}>
        <InfoRows items={contact} />
      </ProfileSectionCard>
      <ProfileSectionCard icon={FileText} tone="info" title={t("warden.profile.additional")} summary={t("warden.profile.additionalHint")}>
        <InfoRows items={additional} />
      </ProfileSectionCard>
      <ProfileSectionCard icon={UserCog} tone="info" title={t("staffProfile.account.title")} summary={t("staffProfile.account.summary")}>
        <InfoRows items={accountItems} />
        {accountQ.isError ? (
          <View className="items-start gap-2 px-4 pb-3">
            <Text variant="footnote" color="muted" accessibilityRole="alert">
              {t("staffProfile.account.error")}
            </Text>
            <Button label={t("common.retry")} variant="secondary" size="sm" onPress={() => void accountQ.refetch()} />
          </View>
        ) : null}
      </ProfileSectionCard>

      <Sheet isOpen={isPhotoSheetOpen} onOpenChange={setPhotoSheetOpen} title={t("profile.photo.title")} description={t("profile.photo.hint")}>
        <View className="gap-2 pb-2">
          {profile.avatarPath ? (
            <Button
              label={t("profile.photo.view")}
              icon={Eye}
              variant="secondary"
              isFullWidth
              onPress={() => {
                setPhotoSheetOpen(false);
                setViewerOpen(true);
              }}
            />
          ) : null}
          <Button label={t("profile.photo.library")} icon={ImageIcon} variant="secondary" isFullWidth onPress={() => void pickPhoto("library")} />
          <Button label={t("profile.photo.camera")} icon={Camera} variant="secondary" isFullWidth onPress={() => void pickPhoto("camera")} />
        </View>
      </Sheet>
      <ProfilePhotoViewer isOpen={isViewerOpen} onClose={() => setViewerOpen(false)} path={profile.avatarPath} name={name} />
    </Screen>
  );
}
