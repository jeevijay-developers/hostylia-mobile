/**
 * One room (web Rooms & beds tab, phone layout: RoomDetailCard +
 * RoomBedsCard + RoomActivityCard), pushed from the Vacancy room list
 * (`?id=`; admin Operations / warden Brief stacks).
 *
 * 1. Cover photo (the first uploaded) or a neutral placeholder, room number,
 *    block · floor and the room state (colour + icon).
 * 2. Facts: type, capacity, occupied, vacant, rent / month (integer paise →
 *    INR), status; amenities.
 * 3. Photos (up to 5, web ROOM_PHOTO_MAX_FILES): tap to view full screen.
 *    The Hostel Admin adds (library or camera; prepared as JPEG under the
 *    5 MB bucket limit) and removes (confirm) photos; storage RLS allows only
 *    the tenant's Hostel Admin to write, so a Warden only views.
 * 4. Beds with their status (colour + icon) and who holds them; with
 *    `rooms_beds_edit` (admin always) a bed opens the bed-status sheet
 *    (fn_set_bed_status, an occupied bed is never changed there).
 * 5. Recent activity, rebuilt from the room's own records (web).
 * 6. Structure edits (room type, rent, amenities, beds) stay on web: "Manage
 *    on web" (admin: the property's Rooms & beds tab; warden: /warden/rooms-beds).
 *
 * Skeleton, not-found and error states; pull to refresh.
 */
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  AirVent,
  Ban,
  Bath,
  Bed,
  BedDouble,
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleDot,
  DoorClosed,
  DoorOpen,
  ExternalLink,
  Fan,
  Flame,
  ImageIcon,
  ImageOff,
  ImagePlus,
  IndianRupee,
  Lamp,
  LayoutGrid,
  Pencil,
  Plus,
  Shirt,
  Sun,
  Trash2,
  User,
  Users,
  Wifi,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  appAlert,
  Button,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Screen,
  SectionHeader,
  Sheet,
  Skeleton,
  Text,
  TonePill,
  haptics,
  useNotify,
} from "@/design";
import { usePropertyMeta } from "@/features/admin/property/queries";
import { capturePhoto, pickPhotos, PhotoPickError, type PickedPhoto } from "@/features/complaints/photos";
import { useFormatters } from "@/lib/format";
import { isUuid } from "@/lib/uuid";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { mediaOverlay } from "@/theme/tokens";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import type { StaffModuleProps } from "../staff-scope";
import { BedStatusSheet, type BedSheetTarget } from "./components/BedStatusSheet";
import { canManageBedStatus, isRoomType, roomState } from "./model";
import {
  buildRoomActivity,
  countRoomBeds,
  knownAmenity,
  ROOM_PHOTO_MAX_FILES,
  roomPhotoErrorKey,
  useRemoveRoomPhoto,
  useRoomDetail,
  useRoomPhotos,
  useRoomStays,
  useUploadRoomPhotos,
  type RoomActivityKind,
  type RoomPhoto,
} from "./room";
import { useStaffToday } from "../shared/today";

const AMENITY_ICON: Readonly<Record<string, LucideIcon>> = {
  WIFI: Wifi,
  AC: AirVent,
  COOLER: Fan,
  WARDROBE: Shirt,
  STUDY_TABLE: Lamp,
  ATTACHED_BATHROOM: Bath,
  GEYSER: Flame,
  BALCONY: Sun,
};

const BED_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: LucideIcon }>> = {
  VACANT: { tone: "info", icon: Bed },
  OCCUPIED: { tone: "success", icon: BedDouble },
  MAINTENANCE: { tone: "warning", icon: Wrench },
  BLOCKED: { tone: "danger", icon: Ban },
};

const ACTIVITY_ICON: Readonly<Record<RoomActivityKind, LucideIcon>> = {
  allocated: BedDouble,
  notice: Bell,
  movedOut: DoorOpen,
  bedMaintenance: Wrench,
  bedBlocked: Ban,
  roomAdded: Plus,
  roomUpdated: Pencil,
};

/** Activity shown before "Show all" (web: as many as fit beside the beds card). */
const ACTIVITY_PREVIEW = 6;
const THUMB = 84;

export function RoomDetailScreen(props: StaffModuleProps) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  if (!props.propertyId) return <StaffNoProperty />;
  return <RoomDetailBody {...props} propertyId={props.propertyId} roomId={isUuid(id) ? id : null} />;
}

function RoomSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
      <Skeleton className="h-48 w-full rounded-2xl" />
      <Card className="gap-3">
        <Skeleton className="h-5 w-32 rounded-md" />
        <Skeleton className="h-4 w-full rounded-md" />
        <Skeleton className="h-4 w-3/4 rounded-md" />
        <Skeleton className="h-4 w-2/3 rounded-md" />
      </Card>
    </View>
  );
}

function RoomPhotoViewer({
  photos,
  index,
  roomNumber,
  onIndexChange,
  onClose,
}: {
  photos: readonly RoomPhoto[];
  index: number | null;
  roomNumber: string;
  onIndexChange: (next: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = index !== null && photos.length > 0;
  const safe = index === null ? 0 : Math.min(Math.max(index, 0), Math.max(photos.length - 1, 0));
  const photo = photos[safe];
  const chrome = (icon: LucideIcon, label: string, onPress: () => void, style: object) => {
    const Icon = icon;
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        className="absolute items-center justify-center rounded-full active:opacity-70"
        style={[{ width: 44, height: 44, backgroundColor: mediaOverlay.scrim }, style]}
      >
        <Icon size={22} color={mediaOverlay.foreground} strokeWidth={2.2} />
      </Pressable>
    );
  };
  return (
    <Modal visible={isOpen} animationType="none" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: mediaOverlay.backdrop }}>
        {photo && !failed.has(photo.path) ? (
          <Image
            source={{ uri: photo.url }}
            cachePolicy="memory"
            contentFit="contain"
            style={{ flex: 1 }}
            accessible
            accessibilityLabel={t("roomDetail.photos.viewA11y", { room: roomNumber, index: safe + 1, count: photos.length })}
            onError={() => setFailed((prev) => new Set(prev).add(photo.path))}
          />
        ) : photo ? (
          <View className="flex-1 items-center justify-center gap-2">
            <ImageOff size={36} color={mediaOverlay.foreground} strokeWidth={1.8} />
            <Text variant="subhead" style={{ color: mediaOverlay.foreground }}>
              {t("roomDetail.photos.unavailable")}
            </Text>
          </View>
        ) : (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={mediaOverlay.foreground} accessibilityLabel={t("common.loading")} />
          </View>
        )}
        {chrome(X, t("common.close"), onClose, { top: insets.top + 8, right: 16 })}
        {photos.length > 1 && safe > 0
          ? chrome(ChevronLeft, t("roomDetail.photos.previous"), () => onIndexChange(safe - 1), { bottom: insets.bottom + 24, left: 24 })
          : null}
        {photos.length > 1 && safe < photos.length - 1
          ? chrome(ChevronRight, t("roomDetail.photos.next"), () => onIndexChange(safe + 1), { bottom: insets.bottom + 24, right: 24 })
          : null}
        {photos.length > 1 ? (
          <View className="absolute left-0 right-0 items-center" style={{ bottom: insets.bottom + 34 }} pointerEvents="none">
            <Text variant="footnote" style={{ color: mediaOverlay.foreground }} accessibilityLiveRegion="polite">
              {t("roomDetail.photos.position", { index: safe + 1, count: photos.length })}
            </Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function RoomDetailBody({
  role,
  tenantId,
  propertyId,
  permissions,
  roomId,
}: StaffModuleProps & { propertyId: string; roomId: string | null }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const muted = useCSSColor("mutedForeground");
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const isAdmin = role === "HOSTEL_ADMIN";
  const canManageBeds = canManageBedStatus(role, permissions.can);

  const roomQ = useRoomDetail(scope, roomId);
  const staysQ = useRoomStays(scope, roomId);
  const photosQ = useRoomPhotos(scope, roomId);
  const metaQ = usePropertyMeta({ tenantId, propertyId });
  const upload = useUploadRoomPhotos(scope, roomId ?? "");
  const remove = useRemoveRoomPhoto();

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [isAddOpen, setAddOpen] = useState(false);
  const [bedSheet, setBedSheet] = useState<BedSheetTarget | null>(null);
  const [isActivityExpanded, setActivityExpanded] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  const onRefresh = () => {
    setPullRefreshing(true);
    void Promise.all([roomQ.refetch(), staysQ.refetch(), photosQ.refetch()]).finally(() => setPullRefreshing(false));
  };
  const openWeb = () => {
    const path = isAdmin ? (metaQ.data ? `/admin/properties/${metaQ.data.slug}/rooms` : "/admin/properties") : "/warden/rooms-beds";
    void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${path}`).catch(() => notify.error(t("adminDashboard.webFailed")));
  };

  if (!roomId) {
    return (
      <Screen bottomInset="safe">
        <Card padded={false}>
          <EmptyState icon={DoorClosed} title={t("roomDetail.notFound")} isCompact />
        </Card>
      </Screen>
    );
  }
  if (roomQ.isLoading) {
    return (
      <Screen bottomInset="safe" contentClassName="pt-3">
        <RoomSkeleton />
      </Screen>
    );
  }
  const room = roomQ.data;
  if (!room) {
    return (
      <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
        <Card padded={false}>
          {roomQ.isError ? (
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("roomDetail.errors.load")}
              action={{ label: t("common.retry"), onPress: () => void roomQ.refetch() }}
              isCompact
            />
          ) : (
            <EmptyState icon={DoorClosed} title={t("roomDetail.notFound")} isCompact />
          )}
        </Card>
      </Screen>
    );
  }

  const photos = photosQ.data ?? [];
  const cover = photos[0];
  const counts = countRoomBeds(room.beds);
  const state = roomState(room);
  const stateLabel =
    state.key === "PARTIAL"
      ? t("staffVacancy.roomState.PARTIAL", { occupied: state.occupied, total: state.total })
      : t(`staffVacancy.roomState.${state.key}`);
  const where = [room.blockName, room.floorName].filter(Boolean).join(" · ");
  const typeLabel = isRoomType(room.roomType) ? t(`staffVacancy.roomTypes.${room.roomType}`) : room.roomType;
  const occupantByBed = new Map(
    (staysQ.data ?? []).filter((s) => s.status !== "CLOSED").map((s) => [s.bedId, s.studentName]),
  );
  const activity = buildRoomActivity(room, staysQ.data ?? []);
  const shownActivity = isActivityExpanded ? activity : activity.slice(0, ACTIVITY_PREVIEW);
  const canAddPhoto = isAdmin && photos.length < ROOM_PHOTO_MAX_FILES;

  const addPhotos = async (source: "library" | "camera") => {
    setAddOpen(false);
    const slots = ROOM_PHOTO_MAX_FILES - photos.length;
    let picked: PickedPhoto[] = [];
    try {
      if (source === "camera") picked = await capturePhoto();
      else {
        const res = await pickPhotos(slots);
        picked = res.photos;
        if (res.failed + res.tooLarge > 0) notify.warning(t("roomDetail.photos.skipped", { count: res.failed + res.tooLarge }));
      }
    } catch (e) {
      notify.error(
        e instanceof PhotoPickError && e.reason === "camera_denied" ? t("profile.photo.cameraDenied") : t("roomDetail.photos.errors.pick"),
      );
      return;
    }
    if (picked.length === 0) return;
    upload.mutate(picked.slice(0, slots), {
      onSuccess: (n) => {
        haptics.success();
        notify.success(t("roomDetail.photos.added", { count: n }));
      },
      onError: (e) => {
        haptics.error();
        notify.error(t(roomPhotoErrorKey(e, "roomDetail.photos.errors.upload")));
      },
    });
  };

  const confirmRemove = (photo: RoomPhoto, index: number) => {
    appAlert(t("roomDetail.photos.removeTitle"), t("roomDetail.photos.removeBody", { index: index + 1, room: room.roomNumber }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("roomDetail.photos.remove"),
        style: "destructive",
        onPress: () =>
          remove.mutate(photo.path, {
            onSuccess: () => {
              haptics.success();
              notify.success(t("roomDetail.photos.removed"));
            },
            onError: (e) => notify.error(t(roomPhotoErrorKey(e, "roomDetail.photos.errors.remove"))),
          }),
      },
    ]);
  };

  const activityText = (kind: RoomActivityKind, who: string | null, bed: string | null) =>
    t(`roomDetail.activity.${kind}`, {
      who: who ?? t("roomDetail.activity.someone"),
      bed: bed ?? t("roomDetail.activity.aBed"),
      room: room.roomNumber,
    });

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh} bottomInset="safe" contentClassName="gap-5 pt-3">
      <Card padded={false} className="overflow-hidden">
        <Pressable
          onPress={cover ? () => setViewerIndex(0) : undefined}
          disabled={!cover}
          accessibilityRole={cover ? "imagebutton" : "image"}
          accessibilityLabel={cover ? t("roomDetail.photos.coverA11y", { room: room.roomNumber }) : t("roomDetail.photos.noneA11y")}
          className="bg-surface-secondary"
          style={{ height: 184 }}
        >
          {cover && !coverFailed ? (
            <Image
              source={{ uri: cover.url }}
              cachePolicy="memory"
              contentFit="cover"
              style={{ flex: 1 }}
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <View className="flex-1 items-center justify-center gap-2">
              {photosQ.isLoading ? (
                <ActivityIndicator accessibilityLabel={t("common.loading")} />
              ) : (
                <>
                  <ImageIcon size={32} color={muted} strokeWidth={1.8} />
                  <Text variant="footnote" color="muted">
                    {t("roomDetail.photos.none")}
                  </Text>
                </>
              )}
            </View>
          )}
        </Pressable>
        <View className="gap-1 p-4">
          <View className="flex-row items-start gap-3">
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="title3" accessibilityRole="header" numberOfLines={2}>
                {t("staffVacancy.roomTitle", { room: room.roomNumber })}
              </Text>
              {where ? (
                <Text variant="footnote" color="muted" numberOfLines={1}>
                  {where}
                </Text>
              ) : null}
            </View>
            <TonePill tone={state.tone} icon={state.icon} label={stateLabel} size="sm" />
          </View>
        </View>
      </Card>

      <View className="gap-2">
        <SectionHeader title={t("roomDetail.facts.title")} />
        <Card className="py-1">
          <KeyValueRow icon={BedDouble} label={t("roomDetail.facts.type")} value={typeLabel} />
          <KeyValueRow icon={Users} label={t("roomDetail.facts.capacity")} value={fmt.count(room.capacity)} hasDivider />
          <KeyValueRow icon={User} label={t("roomDetail.facts.occupied")} value={fmt.count(counts.occupied)} hasDivider />
          <KeyValueRow icon={Bed} label={t("roomDetail.facts.vacant")} value={fmt.count(counts.vacant)} hasDivider />
          <KeyValueRow
            icon={IndianRupee}
            label={t("roomDetail.facts.rent")}
            value={room.baseRentPaise != null ? t("roomDetail.facts.perMonth", { amount: fmt.money(room.baseRentPaise) }) : t("roomDetail.facts.rentNotSet")}
            hasDivider
          />
          <KeyValueRow
            icon={LayoutGrid}
            label={t("roomDetail.facts.status")}
            value={t(`roomDetail.status.${room.status}`, { defaultValue: room.status })}
            hasDivider
          />
        </Card>
      </View>

      {room.amenities.length > 0 ? (
        <View className="gap-2">
          <SectionHeader title={t("roomDetail.amenities.title")} />
          <View className="flex-row flex-wrap gap-2">
            {room.amenities.map((a) => {
              const known = knownAmenity(a);
              return (
                <TonePill
                  key={a}
                  tone="neutral"
                  icon={known ? (AMENITY_ICON[known] ?? CircleDot) : CircleDot}
                  label={known ? t(`roomDetail.amenities.${known}`) : a}
                />
              );
            })}
          </View>
        </View>
      ) : null}

      {!photosQ.isLoading && (photos.length > 0 || isAdmin) ? (
        <View className="gap-2">
          <SectionHeader
            title={t("roomDetail.photos.title")}
            subtitle={isAdmin ? t("roomDetail.photos.limit", { count: photos.length, max: ROOM_PHOTO_MAX_FILES }) : undefined}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3">
            {photos.map((p, i) => (
              <View key={p.path} style={{ width: THUMB }}>
                <Pressable
                  onPress={() => setViewerIndex(i)}
                  onLongPress={isAdmin ? () => confirmRemove(p, i) : undefined}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={t("roomDetail.photos.thumbA11y", { index: i + 1, count: photos.length })}
                  accessibilityHint={isAdmin ? t("roomDetail.photos.thumbAdminHint") : t("roomDetail.photos.thumbHint")}
                  accessibilityActions={isAdmin ? [{ name: "delete", label: t("roomDetail.photos.remove") }] : undefined}
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === "delete") confirmRemove(p, i);
                  }}
                  className="overflow-hidden rounded-xl bg-surface-secondary active:opacity-80"
                  style={{ width: THUMB, height: THUMB }}
                >
                  <Image source={{ uri: p.url }} cachePolicy="memory" contentFit="cover" style={{ flex: 1 }} />
                </Pressable>
                {isAdmin ? (
                  <Pressable
                    onPress={() => confirmRemove(p, i)}
                    disabled={remove.isPending}
                    accessibilityRole="button"
                    accessibilityLabel={t("roomDetail.photos.removeA11y", { index: i + 1 })}
                    className="absolute items-center justify-center rounded-full active:opacity-70"
                    style={{ top: -6, right: -6, width: 32, height: 32, backgroundColor: mediaOverlay.scrim }}
                    hitSlop={8}
                  >
                    <Trash2 size={15} color={mediaOverlay.foreground} strokeWidth={2.2} />
                  </Pressable>
                ) : null}
              </View>
            ))}
            {canAddPhoto ? (
              <Pressable
                onPress={() => setAddOpen(true)}
                disabled={upload.isPending}
                accessibilityRole="button"
                accessibilityLabel={t("roomDetail.photos.add")}
                accessibilityState={{ busy: upload.isPending, disabled: upload.isPending }}
                className="items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-card active:opacity-70"
                style={{ width: THUMB, height: THUMB }}
              >
                {upload.isPending ? (
                  <ActivityIndicator accessibilityLabel={t("roomDetail.photos.uploading")} />
                ) : (
                  <>
                    <ImagePlus size={22} color={muted} strokeWidth={2} />
                    <Text variant="caption1" color="muted">
                      {t("roomDetail.photos.addShort")}
                    </Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </ScrollView>
          {photos.length === 0 && !isAdmin ? null : (
            <Text variant="footnote" color="muted" className="px-1">
              {isAdmin ? t("roomDetail.photos.adminNote") : t("roomDetail.photos.viewNote")}
            </Text>
          )}
        </View>
      ) : null}

      <View className="gap-2">
        <SectionHeader title={t("roomDetail.beds.title")} subtitle={t("roomDetail.beds.subtitle", { count: room.beds.length })} />
        <Card padded={false}>
          {room.beds.length === 0 ? (
            <EmptyState icon={Bed} title={t("staffVacancy.noBeds")} isCompact />
          ) : (
            room.beds.map((b, i) => {
              const visual = BED_VISUAL[b.status] ?? { tone: "neutral" as const, icon: Bed };
              const statusLabel = t(`staffVacancy.bed.${b.status}`, { defaultValue: b.status });
              const occupant = occupantByBed.get(b.id);
              const canOpen = canManageBeds && b.status !== "OCCUPIED";
              return (
                <View key={b.id}>
                  {i > 0 ? <ListSeparator isInset /> : null}
                  <ListRow
                    title={t("roomDetail.beds.bed", { code: b.code })}
                    subtitle={
                      occupant
                        ? occupant
                        : b.status === "OCCUPIED"
                          ? staysQ.isLoading
                            ? t("common.loading")
                            : t("roomDetail.beds.occupiedUnknown")
                          : (b.notes ?? undefined)
                    }
                    leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
                    trailing={<TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />}
                    trailingAccessibilityLabel={statusLabel}
                    hasChevron={canOpen}
                    onPress={
                      canOpen
                        ? () =>
                            setBedSheet({
                              kind: "bed",
                              bed: {
                                id: b.id,
                                code: b.code,
                                roomNumber: room.roomNumber,
                                status: b.status,
                                notes: b.notes,
                                maintenanceUntil: b.maintenance_until,
                              },
                            })
                        : undefined
                    }
                    accessibilityHint={canOpen ? t("staffVacancy.bedStatus.manageHint") : undefined}
                  />
                </View>
              );
            })
          )}
        </Card>
        {staysQ.isError ? (
          <Text variant="footnote" color="destructive" className="px-1">
            {t("roomDetail.errors.stays")}
          </Text>
        ) : null}
      </View>

      <View className="gap-2">
        <SectionHeader title={t("roomDetail.activity.title")} />
        <Card padded={false}>
          {staysQ.isLoading ? (
            <View className="gap-3 p-4" accessible accessibilityLabel={t("common.loading")}>
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-3/4 rounded-md" />
            </View>
          ) : staysQ.isError ? (
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("roomDetail.errors.activity")}
              action={{ label: t("common.retry"), onPress: () => void staysQ.refetch() }}
              isCompact
            />
          ) : (
            shownActivity.map((a, i) => (
              <View key={a.key}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={activityText(a.kind, a.who, a.bed)}
                  subtitle={fmt.dateTime(a.at)}
                  leading={<IconWell icon={ACTIVITY_ICON[a.kind]} tone="neutral" size={36} shape="circle" />}
                  hasChevron={false}
                />
              </View>
            ))
          )}
        </Card>
        {!staysQ.isLoading && !staysQ.isError && activity.length > ACTIVITY_PREVIEW ? (
          <Button
            label={isActivityExpanded ? t("roomDetail.activity.showLess") : t("roomDetail.activity.showAll", { count: activity.length })}
            variant="tertiary"
            size="sm"
            onPress={() => setActivityExpanded((v) => !v)}
          />
        ) : null}
      </View>

      <View className="gap-2">
        <Text variant="footnote" color="muted" className="px-1">
          {t("roomDetail.webNote")}
        </Text>
        <Button
          label={t("propertyOverview.hero.manageOnWeb")}
          icon={ExternalLink}
          variant="tertiary"
          accessibilityHint={t("staff.webModules.hint")}
          onPress={openWeb}
        />
      </View>

      <Sheet isOpen={isAddOpen} onOpenChange={setAddOpen} title={t("roomDetail.photos.add")} description={t("roomDetail.photos.addHint")}>
        <View className="gap-2 pb-2">
          <Button label={t("profile.photo.library")} icon={ImageIcon} variant="secondary" isFullWidth onPress={() => void addPhotos("library")} />
          <Button label={t("profile.photo.camera")} icon={Camera} variant="secondary" isFullWidth onPress={() => void addPhotos("camera")} />
        </View>
      </Sheet>
      <RoomPhotoViewer
        photos={photos}
        index={viewerIndex}
        roomNumber={room.roomNumber}
        onIndexChange={setViewerIndex}
        onClose={() => setViewerIndex(null)}
      />
      {canManageBeds ? <BedStatusSheet target={bedSheet} today={day.today} onClose={() => setBedSheet(null)} /> : null}
    </Screen>
  );
}
