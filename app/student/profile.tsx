/**
 * Student Profile (`/student/profile?tab=personal|academic|kyc|security`),
 * web /student/profile: the header card (photo with View / Change / Remove,
 * name, Student ID, status, Building | Block | Room strip) and four tabs.
 *
 * - Personal: personal info, emergency contact (tap to call), address.
 * - Academic: academic info, admission, hostel stay (block, floor, room, bed).
 * - KYC: overall state and the submitted documents, with a link to upload.
 * - Security: sign-in account, change password, sign out.
 *
 * Gates (web StudentModuleGuard "profile"): `profile_view` opens the screen;
 * `profile_edit` shows the Edit buttons and the photo actions, otherwise the
 * "editing is turned off" note. RLS (`can_student_view_profile` /
 * `can_student_edit_profile`) is the real boundary. Guardians are not shown:
 * web's student profile has no guardian section and students cannot read
 * `guardians` rows under RLS.
 */
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  AtSign,
  BedDouble,
  Building2,
  CalendarDays,
  Camera,
  CircleAlert,
  Clock,
  Droplet,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  HeartPulse,
  Home,
  IdCard,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogOut,
  Mail,
  MapPin,
  Phone,
  School,
  ShieldCheck,
  Trash2,
  UserRound,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

import {
  useInsetSurface,
  AmbientGround,
  appAlert,
  Button,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Screen,
  SegmentedControl,
  Sheet,
  SkeletonCard,
  StatusBadge,
  statusBadgeLabel,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { useSignOut } from "@/features/auth/sign-out";
import { useStudentPermissions } from "@/features/permissions/student";
import {
  EditingLockedNote,
  InfoRows,
  ProfileAvatar,
  ProfilePhotoViewer,
  ProfileSectionCard,
  StudentStatusPill,
  type InfoItem,
} from "@/features/profile/components";
import {
  formatIndianMobile,
  formatProfileAddress,
  parseProfileAddress,
  PROFILE_TABS,
  profileTab,
  telHref,
  type ProfileSection,
  type ProfileTab,
} from "@/features/profile/model";
import {
  ProfileWriteError,
  useAccountInfo,
  useChangeProfilePhoto,
  useProfileExtra,
  useRemoveProfilePhoto,
  type PickedAvatar,
} from "@/features/profile/queries";
import { KycDocumentViewer } from "@/features/staff/kyc/KycDocumentViewer";
import { KycOverallBadge, KYC_OVERALL_VISUAL } from "@/features/student/kyc/components";
import { useKycOverview } from "@/features/student/kyc/queries";
import { kycTypeLabel } from "@/features/student/kyc/rules";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { formatInProperty, usePropertyTimezone } from "@/lib/property-time";
import { sharedRoutes, studentStack } from "@/lib/routes";
import { useStudentSelf, type StudentSelf } from "@/lib/student-queries";

const TAB_ICON: Readonly<Record<ProfileTab, LucideIcon>> = {
  personal: UserRound,
  academic: GraduationCap,
  kyc: ShieldCheck,
  security: KeyRound,
};

function errorKey(error: unknown, fallback: string): string {
  return error instanceof ProfileWriteError ? error.messageKey : fallback;
}

/** "Building · Block · Room" values from the open allocation (web placement strip). */
function placementOf(student: StudentSelf) {
  const bed = student.allocation?.beds ?? null;
  return {
    building: student.property_name,
    block: bed?.blocks?.name ?? null,
    floor: bed?.floors?.name ?? null,
    room: bed?.rooms?.room_number ?? null,
    bed: bed?.code ?? null,
  };
}

function PlacementStrip({ student }: { student: StudentSelf }) {
  const { t } = useTranslation();
  const p = placementOf(student);
  const inset = useInsetSurface();
  const cells: Array<{ key: string; label: string; value: string | null }> = [
    { key: "building", label: t("profile.placement.building"), value: p.building },
    { key: "block", label: t("profile.placement.block"), value: p.block },
    { key: "room", label: t("profile.placement.room"), value: p.room },
  ];
  return (
    <View className="flex-row overflow-hidden rounded-2xl border border-border bg-surface-secondary" style={inset.box}>
      {cells.map((cell, index) => (
        <View
          key={cell.key}
          className={index > 0 ? "min-w-0 flex-1 border-l border-border px-3 py-2.5" : "min-w-0 flex-1 px-3 py-2.5"}
          style={inset.line}
          accessible
          accessibilityLabel={`${cell.label}, ${cell.value ?? t("profile.notAssigned")}`}
        >
          <Text variant="caption1" color="muted" numberOfLines={1}>
            {cell.label}
          </Text>
          <Text variant="subhead" numberOfLines={1} color={cell.value ? "default" : "muted"} className="font-semibold">
            {cell.value ?? t("profile.notAssigned")}
          </Text>
        </View>
      ))}
    </View>
  );
}

function StudentProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const inset = useInsetSurface();
  const signOut = useSignOut();
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = profileTab(params.tab);

  const perms = useStudentPermissions();
  const canView = perms.can("profile", "view");
  const canEdit = perms.can("profile", "edit");

  const self = useStudentSelf();
  const student = self.data ?? null;
  const extra = useProfileExtra();
  const account = useAccountInfo();
  const kyc = useKycOverview(student?.id ?? null);
  const tzQ = usePropertyTimezone(student?.property_id ?? null);
  const tz = tzQ.data ?? null;
  const fmt = useFormatters(tz);
  const locale = APP_LOCALE;

  const changePhoto = useChangeProfilePhoto(student?.id ?? null);
  const removePhoto = useRemoveProfilePhoto(student?.id ?? null);
  const [isPhotoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [isViewerOpen, setViewerOpen] = useState(false);
  const [openDocument, setOpenDocument] = useState<{ id: string; documentType: string } | null>(null);

  if (!perms.isLoading && !canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("profile.noAccessTitle")} description={t("profile.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  const isRefreshing = self.isRefetching || extra.isRefetching || account.isRefetching || kyc.isRefetching;
  const refresh = () => {
    void self.refetch();
    void extra.refetch();
    void account.refetch();
    kyc.refetch();
  };

  if (self.isLoading || (extra.isLoading && !extra.data)) {
    return (
      <Screen>
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={5} />
        </View>
      </Screen>
    );
  }

  if ((self.isError && !student) || (extra.isError && !extra.data)) {
    return (
      <Screen refreshing={isRefreshing} onRefresh={refresh}>
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("profile.loadError")}
            action={{ label: t("common.retry"), onPress: refresh }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (!student) {
    return (
      <Screen refreshing={isRefreshing} onRefresh={refresh}>
        <Card>
          <EmptyState icon={UserRound} title={t("profile.notLinkedTitle")} description={t("profile.notLinkedBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  const photoPath = student.photo_path ?? extra.data?.avatar_path ?? null;
  const isPhotoBusy = changePhoto.isPending || removePhoto.isPending;
  const address = parseProfileAddress(extra.data?.address);
  const placement = placementOf(student);

  const dateKeyText = (value: string | null | undefined) =>
    value ? formatInProperty(value, tz, { day: "numeric", month: "short", year: "numeric" }, locale) : null;

  const openEdit = (section: ProfileSection) =>
    router.push({ pathname: studentStack.profileEdit, params: { section } });
  const editFor = (section: ProfileSection) => (canEdit ? () => openEdit(section) : undefined);

  const pickPhoto = async (source: "library" | "camera") => {
    setPhotoSheetOpen(false);
    // Don't upload a file the `students` update would refuse (profile edit off).
    if (perms.isLoading || !canEdit) return;
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notify.warning(t(source === "camera" ? "profile.photo.cameraDenied" : "profile.photo.libraryDenied"));
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    };
    const result =
      source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : (result.assets[0] ?? null);
    if (!asset) return;
    const picked: PickedAvatar = { uri: asset.uri, width: asset.width, height: asset.height };
    changePhoto.mutate(picked, {
      onSuccess: () => {
        notify.success(t("profile.photo.saved"));
      },
      onError: (error) => {
        notify.error(t(errorKey(error, "profile.photo.uploadFailed")));
      },
    });
  };

  const confirmRemovePhoto = () => {
    setPhotoSheetOpen(false);
    appAlert(t("profile.photo.removeTitle"), t("profile.photo.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profile.photo.remove"),
        style: "destructive",
        onPress: () =>
          removePhoto.mutate(undefined, {
            onSuccess: () => {
              notify.success(t("profile.photo.removed"));
            },
            onError: (error) => notify.error(t(errorKey(error, "profile.errors.saveFailed"))),
          }),
      },
    ]);
  };

  const confirmSignOut = () => {
    appAlert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  };

  const callable = (value: string | null | undefined): Pick<InfoItem, "onPress" | "accessibilityHint"> => {
    const href = telHref(value);
    return href
      ? { onPress: () => void Linking.openURL(href), accessibilityHint: t("profile.callHint") }
      : {};
  };

  const genderText = student.gender ? t(`profile.gender.${student.gender}`, { defaultValue: student.gender }) : null;

  const personalItems: InfoItem[] = [
    { key: "name", icon: UserRound, label: t("profile.fields.fullName"), value: student.full_name },
    {
      key: "id",
      icon: IdCard,
      label: t("profile.fields.studentId"),
      value: student.admission_number,
      trailing: <TonePill tone="neutral" label={t("profile.locked")} size="sm" />,
      trailingA11y: t("profile.locked"),
    },
    { key: "phone", icon: Phone, label: t("profile.fields.phone"), value: formatIndianMobile(student.phone) },
    { key: "email", icon: Mail, label: t("profile.fields.email"), value: student.email },
    { key: "dob", icon: CalendarDays, label: t("profile.fields.dateOfBirth"), value: dateKeyText(student.date_of_birth) },
    { key: "gender", icon: UserRound, label: t("profile.fields.gender"), value: genderText },
    { key: "blood", icon: Droplet, label: t("profile.fields.bloodGroup"), value: extra.data?.blood_group ?? null },
  ];

  const emergencyNumber = extra.data?.emergency_contact_number ?? null;
  const emergencyItems: InfoItem[] = [
    {
      key: "ename",
      icon: UserRound,
      label: t("profile.fields.emergencyContactName"),
      value: extra.data?.emergency_contact_name ?? null,
    },
    {
      key: "enumber",
      icon: Phone,
      label: t("profile.fields.emergencyContactNumber"),
      value: formatIndianMobile(emergencyNumber),
      ...callable(emergencyNumber),
    },
  ];

  const addressItems: InfoItem[] = [
    { key: "address", icon: MapPin, label: t("profile.fields.address"), value: formatProfileAddress(address) },
  ];

  const academicItems: InfoItem[] = [
    { key: "inst", icon: School, label: t("profile.fields.academicInstitute"), value: student.academic_institute },
    { key: "course", icon: GraduationCap, label: t("profile.fields.courseName"), value: student.course_name },
    { key: "year", icon: CalendarDays, label: t("profile.fields.academicYear"), value: student.academic_year },
  ];

  const admissionItems: InfoItem[] = [
    { key: "id", icon: IdCard, label: t("profile.fields.studentId"), value: student.admission_number },
    {
      key: "status",
      icon: FileText,
      label: t("profile.fields.status"),
      value: <StudentStatusPill status={student.status} />,
      a11yValue: t(`profile.status.${student.status}`, { defaultValue: student.status }),
    },
    {
      key: "joined",
      icon: CalendarDays,
      label: t("profile.fields.joinedOn"),
      value: student.joined_at ? fmt.date(student.joined_at) : null,
    },
  ];

  const stayItems: InfoItem[] = [
    { key: "building", icon: Building2, label: t("profile.placement.building"), value: placement.building },
    { key: "block", icon: Home, label: t("profile.placement.block"), value: placement.block },
    { key: "floor", icon: Layers, label: t("profile.placement.floor"), value: placement.floor },
    { key: "room", icon: Home, label: t("profile.placement.room"), value: placement.room },
    { key: "bed", icon: BedDouble, label: t("profile.placement.bed"), value: placement.bed },
  ];

  const accountStatus = extra.data?.status ?? null;
  const accountItems: InfoItem[] = [
    {
      key: "login",
      icon: AtSign,
      label: t("profile.account.loginEmail"),
      value: account.data?.authEmail ?? null,
      trailing: account.data?.authEmail ? (
        <TonePill
          tone={account.data.isEmailVerified ? "success" : "warning"}
          icon={account.data.isEmailVerified ? ShieldCheck : CircleAlert}
          label={t(account.data.isEmailVerified ? "profile.account.verified" : "profile.account.unverified")}
          size="sm"
        />
      ) : undefined,
      trailingA11y: account.data?.authEmail
        ? t(account.data.isEmailVerified ? "profile.account.verified" : "profile.account.unverified")
        : undefined,
    },
    {
      key: "loginPhone",
      icon: Phone,
      label: t("profile.account.loginPhone"),
      value: formatIndianMobile(account.data?.authPhone ?? null),
    },
    {
      key: "last",
      icon: Clock,
      label: t("profile.account.lastLogin"),
      value: account.data?.lastSignInAt ? fmt.dateTime(account.data.lastSignInAt) : null,
    },
    {
      key: "status",
      icon: ShieldCheck,
      label: t("profile.account.status"),
      value: accountStatus ? <StatusBadge status={accountStatus} /> : null,
      // Spoken as StatusBadge shows it (translated), not the raw profiles.status enum.
      a11yValue: accountStatus ? statusBadgeLabel(t, accountStatus) : undefined,
    },
  ];

  const kycVisual = KYC_OVERALL_VISUAL[kyc.overall];

  return (
    <Screen refreshing={isRefreshing} onRefresh={refresh} contentClassName="gap-4">
      {/* Header card */}
      <Card className="gap-4 p-5">
        <View className="flex-row items-center gap-4">
          <ProfileAvatar
            name={student.full_name}
            path={photoPath}
            isBusy={isPhotoBusy}
            onPress={canEdit || photoPath ? () => setPhotoSheetOpen(true) : undefined}
          />
          <View className="min-w-0 flex-1 gap-1.5">
            <Text variant="title2" numberOfLines={2} accessibilityRole="header">
              {student.full_name}
            </Text>
            <Text variant="footnote" color="muted" selectable>
              {t("profile.studentIdValue", { id: student.admission_number })}
            </Text>
            <View className="flex-row">
              <StudentStatusPill status={student.status} />
            </View>
          </View>
        </View>
        <PlacementStrip student={student} />
      </Card>

      <SegmentedControl
        options={PROFILE_TABS.map((value) => ({ value, label: t(`profile.tabs.${value}`) }))}
        value={tab}
        onChange={(next) => router.setParams({ tab: next })}
        accessibilityLabel={t("profile.tabs.label")}
      />

      {!canEdit && (tab === "personal" || tab === "academic") ? <EditingLockedNote /> : null}

      {tab === "personal" ? (
        <>
          <ProfileSectionCard
            icon={TAB_ICON.personal}
            title={t("profile.sections.personal")}
            editLabel={t("profile.editSection", { section: t("profile.sections.personal") })}
            onEdit={editFor("personal")}
          >
            <InfoRows items={personalItems} />
          </ProfileSectionCard>
          <ProfileSectionCard
            icon={HeartPulse}
            tone="danger"
            title={t("profile.sections.emergency")}
            summary={t("profile.sections.emergencyHint")}
            editLabel={t("profile.editSection", { section: t("profile.sections.emergency") })}
            onEdit={editFor("emergency")}
          >
            <InfoRows items={emergencyItems} />
          </ProfileSectionCard>
          <ProfileSectionCard
            icon={MapPin}
            tone="info"
            title={t("profile.sections.address")}
            editLabel={t("profile.editSection", { section: t("profile.sections.address") })}
            onEdit={editFor("address")}
          >
            <InfoRows items={addressItems} />
          </ProfileSectionCard>
        </>
      ) : null}

      {tab === "academic" ? (
        <>
          <ProfileSectionCard
            icon={TAB_ICON.academic}
            title={t("profile.sections.academic")}
            editLabel={t("profile.editSection", { section: t("profile.sections.academic") })}
            onEdit={editFor("academic")}
          >
            <InfoRows items={academicItems} />
          </ProfileSectionCard>
          <ProfileSectionCard icon={IdCard} tone="info" title={t("profile.sections.admission")}>
            <InfoRows items={admissionItems} />
          </ProfileSectionCard>
          <ProfileSectionCard icon={BedDouble} tone="brand" title={t("profile.sections.stay")}>
            {student.allocation ? (
              <InfoRows items={stayItems} />
            ) : (
              <View className="px-4 pb-4">
                <Text variant="subhead" color="muted">
                  {t("profile.noRoomYet")}
                </Text>
              </View>
            )}
          </ProfileSectionCard>
        </>
      ) : null}

      {tab === "kyc" ? (
        <ProfileSectionCard
          icon={kycVisual.icon}
          tone={kycVisual.tone}
          title={t("studentKyc.statusTitle")}
          // While loading / after a failed read `overall` falls back to "none": say nothing then.
          summary={kyc.isLoading || kyc.isError ? undefined : t(`studentKyc.statusDescription.${kyc.overall}`)}
        >
          <View className="gap-3 px-4 pb-4">
            {kyc.isLoading ? (
              <SkeletonCard lines={2} />
            ) : kyc.isError ? (
              <EmptyState
                icon={CircleAlert}
                tone="danger"
                title={t("studentKyc.loadFailed")}
                action={{ label: t("common.retry"), onPress: kyc.refetch }}
                isCompact
              />
            ) : (
              <>
                <View className="flex-row">
                  <KycOverallBadge overall={kyc.overall} />
                </View>
                {kyc.docs.length === 0 ? (
                  <Text variant="subhead" color="muted">
                    {t("studentKyc.docs.none")}
                  </Text>
                ) : (
                  <View className="overflow-hidden rounded-2xl border border-border" style={inset.box}>
                    {kyc.docs.map((doc, index) => (
                      <View key={doc.id}>
                        {index > 0 ? <ListSeparator /> : null}
                        <ListRow
                          title={kycTypeLabel(t, doc.document_type)}
                          subtitle={
                            doc.verification_status === "REJECTED" && doc.rejection_reason
                              ? t("studentKyc.docs.reason", { reason: doc.rejection_reason })
                              : t("studentKyc.docs.submittedOn", { date: fmt.date(doc.created_at) })
                          }
                          trailing={<StatusBadge status={doc.verification_status} />}
                          trailingAccessibilityLabel={statusBadgeLabel(t, doc.verification_status)}
                          hasChevron
                          accessibilityHint={t("staffKyc.viewHint")}
                          onPress={() => setOpenDocument({ id: doc.id, documentType: doc.document_type })}
                        />
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
            <Button
              label={t(kyc.overall === "verified" ? "profile.kyc.viewDocuments" : "studentKyc.homeAction")}
              icon={FileText}
              variant={kyc.overall === "verified" ? "secondary" : "primary"}
              isFullWidth
              onPress={() => router.push(studentStack.kyc)}
            />
          </View>
        </ProfileSectionCard>
      ) : null}

      {tab === "security" ? (
        <>
          <ProfileSectionCard icon={AtSign} tone="info" title={t("profile.sections.account")}>
            {account.isLoading ? (
              <View className="px-4 pb-4">
                <SkeletonCard lines={3} />
              </View>
            ) : account.isError && !account.data ? (
              <View className="px-4 pb-4">
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("profile.account.loadError")}
                  action={{ label: t("common.retry"), onPress: () => void account.refetch() }}
                  isCompact
                />
              </View>
            ) : (
              <InfoRows items={accountItems} />
            )}
          </ProfileSectionCard>
          <Card padded={false}>
            <ListRow
              leading={<IconWell icon={KeyRound} tone="brand" size={36} />}
              title={t("profile.security.changePassword")}
              subtitle={t("profile.security.changePasswordHint")}
              hasChevron
              onPress={() => router.push(sharedRoutes.changePassword)}
            />
          </Card>
          <Button
            label={t("common.signOut")}
            icon={LogOut}
            variant="danger"
            isFullWidth
            onPress={confirmSignOut}
          />
        </>
      ) : null}

      <Sheet
        isOpen={isPhotoSheetOpen}
        onOpenChange={setPhotoSheetOpen}
        title={t("profile.photo.title")}
        description={canEdit ? t("profile.photo.hint") : undefined}
      >
        <View className="gap-2 pb-2">
          {photoPath ? (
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
          {canEdit ? (
            <>
              <Button
                label={t("profile.photo.library")}
                icon={ImageIcon}
                variant="secondary"
                isFullWidth
                onPress={() => void pickPhoto("library")}
              />
              <Button
                label={t("profile.photo.camera")}
                icon={Camera}
                variant="secondary"
                isFullWidth
                onPress={() => void pickPhoto("camera")}
              />
              {photoPath ? (
                <Button label={t("profile.photo.remove")} icon={Trash2} variant="danger" isFullWidth onPress={confirmRemovePhoto} />
              ) : null}
            </>
          ) : null}
        </View>
      </Sheet>

      <KycDocumentViewer document={openDocument} onClose={() => setOpenDocument(null)} />

      <ProfilePhotoViewer
        isOpen={isViewerOpen}
        onClose={() => setViewerOpen(false)}
        path={photoPath}
        name={student.full_name}
      />
    </Screen>
  );
}

export default function StudentProfileRoute() {
  return (
    <AmbientGround>
      <StudentProfileScreen />
    </AmbientGround>
  );
}
