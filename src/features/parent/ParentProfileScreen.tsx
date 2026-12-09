/**
 * Parent My profile (`/parent/profile`, web /parent/profile
 * `ParentProfileScreen`), pushed above the tabs from the Profile & Settings
 * identity card.
 *
 * 1. Header: photo (view / gallery / camera, the caller's own `profiles`
 *    avatar), name, "Parent" + account status (colour + icon + words), and a
 *    strip with Mobile · Children · Occupation. Edit opens the form.
 * 2. Contact & address: mobile (locked: the sign-in number, staff-only),
 *    email, occupation, address.
 * 3. Sign-in & account: login email (+ Verified), last login.
 * 4. Linked children: ONLY children `fn_parent_linked_children` returned
 *    (the parent scope). Each card shows the relationship, primary /
 *    emergency-contact badges, status (only when the profile is shared),
 *    ID, hostel and, only with `can_view_room_allocation`, the room; then
 *    "What you can see": every link flag as Allowed / Off, read-only (set by
 *    the hostel). Children at another hostel are listed with a switch hint.
 *
 * Password, language, theme and sign out live in Profile & Settings.
 */
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import {
  ArrowLeftRight,
  BadgeCheck,
  Briefcase,
  Building2,
  Camera,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Clock,
  DoorClosed,
  Eye,
  HeartPulse,
  IdCard,
  ImageIcon,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  Star,
  Trash2,
  UserCog,
  UserRoundX,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Linking, Pressable, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated";

import {
  Button,
  CapabilityList,
  Card,
  EmptyState,
  fadeIn,
  fadeOut,
  haptics,
  layoutTransition,
  ListRow,
  ListSeparator,
  MetricStrip,
  Reveal,
  Screen,
  SectionHeader,
  Sheet,
  Skeleton,
  StorageAvatar,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { InfoRows, ProfileAvatar, ProfilePhotoViewer, ProfileSectionCard, StudentStatusPill, type InfoItem } from "@/features/profile/components";
import { formatProfileAddress, formatIndianMobile } from "@/features/profile/model";
import { useMyProfileSummary } from "@/features/shell/header";
import { useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { parentStack } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

import { childRoomValue } from "./format";
import {
  guardianProfileErrorKey,
  PARENT_ACCESS_ITEMS,
  relationshipLabel,
  sharedCount,
  useChangeGuardianPhoto,
  useRemoveGuardianPhoto,
  useGuardianAccount,
  useGuardianLinks,
  useOwnGuardian,
  type GuardianLink,
} from "./profile";
import { useParentScope, type ParentScope } from "./scope";


/** Disclosure chevron that turns with the panel (Reduce Motion: instant). */
function ExpandChevron({ isOpen, color }: { isOpen: boolean; color: string }) {
  const turn = useDerivedValue(() =>
    withTiming(isOpen ? 180 : 0, { duration: 200, reduceMotion: ReduceMotion.System }),
  );
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Animated.View style={style}>
      <ChevronDown size={18} color={color} strokeWidth={2} />
    </Animated.View>
  );
}

function ProfileSkeleton({ label }: { label: string }) {
  return (
    <View className="gap-4" accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <Card className="gap-4">
        <View className="flex-row items-center gap-4">
          <Skeleton className="h-20 w-20 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-5 w-40 rounded-md" />
            <Skeleton className="h-4 w-24 rounded-md" />
          </View>
        </View>
        <Skeleton className="h-14 w-full rounded-2xl" />
      </Card>
      {[0, 1].map((i) => (
        <Card key={i} className="gap-3">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-3/4 rounded-md" />
        </Card>
      ))}
    </View>
  );
}

function LinkedChildCard({
  child,
  link,
  isSelected,
  isLinksLoading,
  onSelect,
}: {
  child: ParentChild;
  link: GuardianLink | undefined;
  isSelected: boolean;
  isLinksLoading: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const [isAccessOpen, setAccessOpen] = useState(isSelected);
  const relationship = relationshipLabel(t, link?.relationship) ?? (isLinksLoading ? null : t("parentProfile.guardian"));
  const shared = sharedCount(child);
  const room = childRoomValue(child, t);

  const cells = [
    { key: "id", icon: IdCard, label: t("parentProfile.studentId"), value: child.admission_number || null },
    { key: "hostel", icon: Building2, label: t("parentProfile.hostel"), value: child.property_name || null },
    ...(child.can_view_room_allocation
      ? [{ key: "room", icon: DoorClosed, label: t("parentProfile.room"), value: room }]
      : []),
  ];

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-3">
        <StorageAvatar path={child.photo_path} name={child.student_name} size="lg" isDecorative />
        <View className="min-w-0 flex-1 gap-0.5" accessible accessibilityLabel={[child.student_name, relationship].filter(Boolean).join(", ")}>
          <Text variant="headline" numberOfLines={2}>
            {child.student_name}
          </Text>
          {relationship ? (
            <Text variant="subhead" color="muted" numberOfLines={1}>
              {t("parentProfile.yourRelationship", { relationship })}
            </Text>
          ) : (
            <Skeleton className="h-4 w-24 rounded-md" />
          )}
        </View>
        {child.status ? <StudentStatusPill status={child.status} /> : null}
      </View>

      {link?.isPrimary || link?.isEmergencyContact || isSelected ? (
        <View className="flex-row flex-wrap gap-1.5">
          {isSelected ? <TonePill tone="brand" icon={CircleCheck} label={t("parentProfile.viewingNow")} size="sm" /> : null}
          {link?.isPrimary ? <TonePill tone="brand" icon={Star} label={t("parentProfile.primaryGuardian")} size="sm" /> : null}
          {link?.isEmergencyContact ? (
            <TonePill tone="info" icon={HeartPulse} label={t("parentProfile.emergencyContact")} size="sm" />
          ) : null}
        </View>
      ) : null}

      <MetricStrip items={cells} emptyLabel={t("parentProfile.notProvided")} />

      <Pressable
        onPress={() => {
          haptics.selection();
          setAccessOpen((open) => !open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: isAccessOpen }}
        accessibilityLabel={t("parentProfile.accessToggleA11y", { name: child.student_name, count: shared, total: PARENT_ACCESS_ITEMS.length })}
        className="min-h-11 flex-row items-center gap-2 active:opacity-70"
      >
        <ShieldCheck size={16} color={muted} strokeWidth={2} />
        <Text variant="subhead" className="min-w-0 flex-1 font-semibold">
          {t("parentProfile.accessTitle")}
        </Text>
        <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
          {t("parentProfile.accessCount", { count: shared, total: PARENT_ACCESS_ITEMS.length })}
        </Text>
        <ExpandChevron isOpen={isAccessOpen} color={muted} />
      </Pressable>
      {isAccessOpen ? (
        <Animated.View entering={fadeIn} exiting={fadeOut} layout={layoutTransition}>
          <View className="gap-2">
          <CapabilityList
            items={PARENT_ACCESS_ITEMS.map((item) => ({
              key: item.flag,
              icon: item.icon,
              label: t(`parentProfile.access.${item.key}`),
              isOn: child[item.flag],
            }))}
            onLabel={t("parentProfile.accessOn")}
            offLabel={t("parentProfile.accessOff")}
          />
          <View className="flex-row items-start gap-1.5 px-1">
            <Lock size={12} color={muted} strokeWidth={2} style={{ marginTop: 3 }} />
            <Text variant="footnote" color="muted" className="min-w-0 flex-1">
              {t("parentProfile.accessHint")}
            </Text>
          </View>
          </View>
        </Animated.View>
      ) : null}

      {!isSelected ? (
        <Button
          label={t("parentProfile.viewChild", { name: child.student_name })}
          icon={ArrowLeftRight}
          variant="secondary"
          size="sm"
          isFullWidth
          onPress={onSelect}
        />
      ) : null}
    </Card>
  );
}

function LinkedChildren({ scope, links, isLinksLoading }: { scope: ParentScope; links: Map<string, GuardianLink> | undefined; isLinksLoading: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const { switchWorkspace } = useWorkspace();
  const others = scope.otherHostels.filter((o) => o.workspaceKey !== null);

  return (
    <View className="gap-3">
      <SectionHeader title={t("parentProfile.childrenTitle")} subtitle={t("parentProfile.childrenSubtitle")} />
      {scope.status === "loading" ? (
        <Card className="gap-3">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </Card>
      ) : scope.status === "error" ? (
        <Card>
          <EmptyState
            isCompact
            icon={CircleAlert}
            tone="danger"
            title={t("parentProfile.childrenError")}
            action={{ label: t("common.retry"), onPress: scope.refetch }}
          />
        </Card>
      ) : scope.children.length === 0 ? (
        <Card>
          <EmptyState isCompact icon={Users} title={t("parentScope.pending.title")} description={t("parentScope.pending.body")} />
        </Card>
      ) : (
        scope.children.map((c, index) => (
          <Reveal key={c.student_id} index={index + 3}>
            <LinkedChildCard
              child={c}
              link={links?.get(c.student_id)}
              isLinksLoading={isLinksLoading}
              isSelected={c.student_id === scope.child?.student_id}
              onSelect={() => {
                haptics.selection();
                scope.selectChild(c.student_id);
                notify.success(t("parentProfile.switched", { name: c.student_name }));
              }}
            />
          </Reveal>
        ))
      )}

      {others.length > 0 ? (
        <View className="gap-2">
          <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
            {t("parentScope.otherHostels")}
          </Text>
          <Card padded={false}>
            {others.map((o, index) => (
              <View key={o.child.student_id}>
                {index > 0 ? <ListSeparator /> : null}
                <ListRow
                  title={o.child.student_name}
                  subtitle={o.child.property_name || undefined}
                  leading={<StorageAvatar path={o.child.photo_path} name={o.child.student_name} size="md" isDecorative />}
                  accessibilityHint={t("parentScope.switchHostelHint")}
                  onPress={() => {
                    haptics.selection();
                    if (o.workspaceKey) void switchWorkspace(o.workspaceKey);
                  }}
                />
              </View>
            ))}
          </Card>
          <Text variant="footnote" color="muted" className="px-4">
            {t("parentProfile.otherHostelsHint")}
          </Text>
        </View>
      ) : null}
      {/* Only with a linked child here: the emergency sheet needs one for the
          hostel's contacts (with none, the "access pending" copy covers it). */}
      {scope.children.length > 0 ? (
        <Button
          label={t("parentProfile.missingChild")}
          variant="ghost"
          size="sm"
          className="self-center"
          accessibilityHint={t("parentProfile.missingChildHint")}
          onPress={() => router.push(parentStack.emergency)}
        />
      ) : null}
    </View>
  );
}

export function ParentProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const fmt = useFormatters();
  const scope = useParentScope();
  const tenantId = scope.tenantId;
  const userId = scope.userId;
  const guardianQ = useOwnGuardian(tenantId, userId);
  const guardian = guardianQ.data ?? null;
  const linksQ = useGuardianLinks(tenantId, guardian?.id ?? null);
  const accountQ = useGuardianAccount(tenantId, userId);
  const profileQ = useMyProfileSummary();
  const changePhoto = useChangeGuardianPhoto(userId);
  const removePhoto = useRemoveGuardianPhoto(userId);
  const isPhotoBusy = changePhoto.isPending || removePhoto.isPending;
  const [isPhotoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [isViewerOpen, setViewerOpen] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const onRefresh = () => {
    setPullRefreshing(true);
    scope.refetch();
    void Promise.all([guardianQ.refetch(), linksQ.refetch(), accountQ.refetch(), profileQ.refetch()]).finally(() =>
      setPullRefreshing(false),
    );
  };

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
    if (isPhotoBusy) return;
    // The system photo picker needs no permission (iOS 14+, Android photo picker).
    if (source === "camera" && !(await ensureCamera())) return;
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : (result.assets[0] ?? null);
    if (!asset) return;
    changePhoto.mutate(asset, {
      onSuccess: () => {
        haptics.success();
        notify.success(t("profile.photo.saved"));
      },
      onError: (error) => notify.error(t(guardianProfileErrorKey(error, "profile.photo.uploadFailed"))),
    });
  };

  // Web use-parent-profile `removePhoto`: confirm, then clear avatar_path (initials show).
  const confirmRemovePhoto = () => {
    setPhotoSheetOpen(false);
    Alert.alert(t("profile.photo.removeTitle"), t("profile.photo.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profile.photo.remove"),
        style: "destructive",
        onPress: () => {
          if (removePhoto.isPending) return;
          removePhoto.mutate(undefined, {
            onSuccess: () => {
              haptics.success();
              notify.success(t("profile.photo.removed"));
            },
            onError: (error) => notify.error(t(guardianProfileErrorKey(error, "parentProfile.errors.photoRemoveFailed"))),
          });
        },
      },
    ]);
  };

  if (guardianQ.isLoading || (!tenantId && scope.status === "loading")) {
    return (
      <Screen bottomInset="safe">
        <ProfileSkeleton label={t("common.loading")} />
      </Screen>
    );
  }

  if (guardianQ.isError && !guardian) {
    return (
      <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("parentProfile.loadErrorTitle")}
            description={t("parentProfile.loadErrorBody")}
            action={{ label: t("common.retry"), onPress: () => void guardianQ.refetch() }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (!guardian) {
    return (
      <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
        <Card>
          <EmptyState
            icon={UserRoundX}
            title={t("parentProfile.missingTitle")}
            description={t("parentProfile.missingBody")}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const name = guardian.fullName || profileQ.data?.full_name || t("auth.workspace.role.PARENT");
  const avatarPath = profileQ.data?.avatar_path ?? null;
  const phone = formatIndianMobile(guardian.phone) ?? guardian.phone;
  const isActive = guardian.isPortalEnabled && guardian.status !== "INACTIVE" && guardian.status !== "BLOCKED";
  const statusLabel = isActive ? t("parentProfile.active") : t("parentProfile.inactive");
  const notAdded = t("parentProfile.notProvided");
  const childCount = scope.children.length + scope.otherHostels.length;

  const contact: InfoItem[] = [
    {
      key: "mobile",
      icon: Phone,
      label: t("parentProfile.mobile"),
      value: phone,
      trailing: <TonePill tone="neutral" icon={Lock} label={t("parentProfile.locked")} size="sm" />,
      trailingA11y: t("parentProfile.mobileLocked"),
    },
    { key: "email", icon: Mail, label: t("parentProfile.email"), value: guardian.email },
    { key: "occupation", icon: Briefcase, label: t("parentProfile.occupation"), value: guardian.occupation },
    { key: "address", icon: MapPin, label: t("parentProfile.address"), value: formatProfileAddress(guardian.address) },
  ];

  const account = accountQ.data;
  const verifiedLabel = t("parentProfile.verified");
  const accountItems: InfoItem[] = [
    {
      key: "loginEmail",
      icon: Mail,
      label: t("parentProfile.loginEmail"),
      value: accountQ.isLoading ? t("common.loading") : (account?.authEmail ?? (phone ? t("parentProfile.phoneSignIn") : null)),
      trailing:
        account?.authEmail && account.isEmailVerified ? (
          <TonePill tone="success" icon={CircleCheck} label={verifiedLabel} size="sm" />
        ) : undefined,
      trailingA11y: account?.authEmail && account.isEmailVerified ? verifiedLabel : undefined,
    },
    {
      key: "lastLogin",
      icon: Clock,
      label: t("parentProfile.lastLogin"),
      value: accountQ.isLoading
        ? t("common.loading")
        : accountQ.isError
          ? t("parentProfile.unavailable")
          : account?.lastSignInAt
            ? fmt.dateTime(account.lastSignInAt)
            : null,
    },
    {
      key: "status",
      icon: ShieldCheck,
      label: t("parentProfile.accountStatus"),
      value: (
        <TonePill
          tone={isActive ? "success" : "neutral"}
          icon={isActive ? CircleCheck : CircleMinus}
          label={statusLabel}
          size="sm"
        />
      ),
      a11yValue: statusLabel,
    },
  ];

  return (
    <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh} contentClassName="gap-4">
      <Reveal index={0}>
        <Card className="gap-4">
          <View className="flex-row items-center gap-4">
            <ProfileAvatar name={name} path={avatarPath} isBusy={isPhotoBusy} onPress={() => setPhotoSheetOpen(true)} />
            <View className="min-w-0 flex-1 gap-1.5">
              <Text variant="title3" numberOfLines={2} accessibilityRole="header">
                {name}
              </Text>
              <View className="flex-row flex-wrap gap-1.5">
                <TonePill tone="brand" icon={BadgeCheck} label={t("auth.workspace.role.PARENT")} size="sm" />
                <TonePill
                  tone={isActive ? "success" : "neutral"}
                  icon={isActive ? CircleCheck : CircleMinus}
                  label={statusLabel}
                  size="sm"
                />
              </View>
            </View>
          </View>
          <MetricStrip
            emptyLabel={notAdded}
            items={[
              { key: "mobile", icon: Phone, label: t("parentProfile.mobile"), value: phone },
              { key: "children", icon: Users, label: t("parentProfile.children"), value: String(childCount) },
              { key: "occupation", icon: Briefcase, label: t("parentProfile.occupation"), value: guardian.occupation },
            ]}
          />
          <Button
            label={t("parentProfile.edit")}
            icon={Pencil}
            variant="secondary"
            isFullWidth
            onPress={() => router.push(parentStack.profileEdit)}
          />
        </Card>
      </Reveal>

      <Reveal index={1}>
        <ProfileSectionCard
          icon={Mail}
          title={t("parentProfile.contactTitle")}
          summary={t("parentProfile.contactSummary")}
          editLabel={t("parentProfile.editContact")}
          onEdit={() => router.push(parentStack.profileEdit)}
        >
          <InfoRows items={contact} />
        </ProfileSectionCard>
      </Reveal>

      <Reveal index={2}>
        <ProfileSectionCard icon={UserCog} tone="info" title={t("parentProfile.accountTitle")} summary={t("parentProfile.accountSummary")}>
          <InfoRows items={accountItems} />
          {accountQ.isError ? (
            <View className="items-start gap-2 px-4 pb-3">
              <Text variant="footnote" color="muted" accessibilityRole="alert">
                {t("parentProfile.accountError")}
              </Text>
              <Button label={t("common.retry")} variant="secondary" size="sm" onPress={() => void accountQ.refetch()} />
            </View>
          ) : null}
        </ProfileSectionCard>
      </Reveal>

      <LinkedChildren scope={scope} links={linksQ.data} isLinksLoading={linksQ.isLoading} />

      <Sheet isOpen={isPhotoSheetOpen} onOpenChange={setPhotoSheetOpen} title={t("profile.photo.title")} description={t("profile.photo.hint")}>
        <View className="gap-2 pb-2">
          {avatarPath ? (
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
          {avatarPath ? (
            <Button label={t("profile.photo.remove")} icon={Trash2} variant="danger" isFullWidth onPress={confirmRemovePhoto} />
          ) : null}
        </View>
      </Sheet>
      <ProfilePhotoViewer isOpen={isViewerOpen} onClose={() => setViewerOpen(false)} path={avatarPath} name={name} />
    </Screen>
  );
}
