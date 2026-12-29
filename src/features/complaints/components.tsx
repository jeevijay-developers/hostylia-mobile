/**
 * Student complaint UI pieces (Phase 2; web src/components/student/complaints/*):
 *
 * - `ComplaintStatusPill` / `ComplaintPriorityPill`: tone + icon + label.
 * - `ComplaintListRow`: one complaint in the list (category icon, title,
 *   number · category, raised date, status).
 * - `ComplaintFilterSheet`: priority, category, sort (web ComplaintFiltersSheet),
 *   glass chips + glow button on the glass sheet.
 * - `CategoryPickerSheet` + `CategoryField`: the hostel's categories with their
 *   description, default priority and target time (web category select); the
 *   picker rows are glass (it is a sheet, glass for every role).
 * - `PriorityAutoNote`: "Priority is set automatically" in place of a
 *   priority picker (CMP1: the database sets it on insert, no one changes it).
 * - `PhotoPickerField`: up to 3 photos from the camera or the library, with
 *   thumbnails and remove buttons (web ComplaintPhotoPicker).
 * - `AddComplaintPhotosSheet`: add photos to a filed complaint (B10 fallback).
 * - `ComplaintPhotoGrid`: signed-URL thumbnails that open the viewer.
 * - `ComplaintConversation`: bubbles + composer (web ComplaintConversation).
 * - `ComplaintRatingCard`: 1–5 stars + optional comment, once (web rating card).
 * - `ReopenComplaintSheet`: reason required, posted as a comment (web dialog).
 * - `OfficeContactCard`, `ComplaintFaq`: Help screen (web HostelHelpScreen).
 */
import { Image } from "expo-image";
import type { TFunction } from "i18next";
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  CircleX,
  Clock,
  Eye,
  EyeOff,
  FilePlus2,
  ImageOff,
  ImagePlus,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Upload,
  Users,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";

import { KeyboardAwareField } from "@/components/ui/KeyboardAwareScroll";
import {
  useInsetSurface,
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  GlassChoiceChip,
  GlassIconWell,
  GlassLink,
  GlowButton,
  haptics,
  IconWell,
  useGlassToneGlyph,
  ListRow,
  ListSeparator,
  Sheet,
  SheetScrollView,
  Skeleton,
  SkeletonListRow,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { Formatters } from "@/lib/format";
import {
  COMPLAINT_COMMENT_MAX,
  COMPLAINT_PRIORITIES,
  COMPLAINT_RATING_COMMENT_MAX,
  complaintCommentSchema,
} from "@/schemas/complaint";
import { mediaOverlay } from "@/theme/tokens";
import { useCSSColor, useGlassUi, useToneColors } from "@/theme/use-theme-colors";

import {
  ANY,
  authorRoleKey,
  categoryVisual,
  complaintPriorityVisual,
  complaintStatusVisual,
  DEFAULT_LIST_FILTERS,
  formatSla,
  isOwnComment,
  MAX_COMPLAINT_PHOTOS,
  UNCATEGORISED,
  type ComplaintAttachment,
  type ComplaintAudience,
  type ComplaintCategory,
  type ComplaintComment,
  type ComplaintListFilters,
  type ComplaintSort,
  type StudentComplaint,
} from "./model";
import { capturePhoto, PhotoPickError, pickPhotos, type PickedPhoto } from "./photos";
import {
  complaintWriteErrorKey,
  telUrl,
  useAddComplaintComment,
  useAddComplaintPhotos,
  useComplaintCategories,
  useComplaintComments,
  useComplaintPhotoUrl,
  useOfficeContact,
  useRateComplaint,
  useReopenComplaint,
} from "./queries";

/** Translated message for a failed complaint write. */
export function complaintErrorMessage(e: unknown, t: (key: string) => string, fallbackKey: string): string {
  return t(complaintWriteErrorKey(e, fallbackKey));
}

// ─── Pills ──────────────────────────────────────────────────────────────────

export function ComplaintStatusPill({
  status,
  size = "sm",
  audience = "student",
}: {
  status: string;
  size?: "sm" | "md";
  audience?: ComplaintAudience;
}) {
  const { t } = useTranslation();
  const v = complaintStatusVisual(status, audience);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function ComplaintPriorityPill({ priority, size = "sm" }: { priority: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = complaintPriorityVisual(priority);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

// ─── List row ───────────────────────────────────────────────────────────────

export function ComplaintListRow({
  complaint,
  fmt,
  onPress,
  audience = "student",
}: {
  complaint: StudentComplaint;
  fmt: Formatters;
  onPress: () => void;
  audience?: ComplaintAudience;
}) {
  const { t } = useTranslation();
  const category = categoryVisual(complaint.category_name);
  const status = complaintStatusVisual(complaint.status, audience);
  const number = complaint.complaint_number || t("complaints.numberFallback");
  const subtitle = complaint.category_name ? `${number} · ${complaint.category_name}` : number;
  return (
    <ListRow
      leading={<IconWell icon={category.icon} tone={category.tone} size={40} />}
      title={complaint.title || t("complaints.untitled")}
      subtitle={subtitle}
      meta={t("complaints.list.raisedOn", { date: fmt.dayMonth(complaint.created_at) })}
      trailing={<ComplaintStatusPill status={complaint.status} audience={audience} />}
      trailingAccessibilityLabel={t(status.labelKey)}
      onPress={onPress}
      accessibilityHint={t("complaints.list.openHint")}
    />
  );
}

// ─── Chips ──────────────────────────────────────────────────────────────────

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  const c = useGlassUi();
  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold" style={{ color: c.ink }}>
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
        {children}
      </View>
    </View>
  );
}

// ─── Filters ────────────────────────────────────────────────────────────────

export function ComplaintFilterSheet({
  isOpen,
  onOpenChange,
  filters,
  onApply,
  categories,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ComplaintListFilters;
  onApply: (next: ComplaintListFilters) => void;
  categories: ReadonlyArray<{ key: string; name: string | null }>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(filters);

  useEffect(() => {
    if (isOpen) setDraft(filters);
  }, [filters, isOpen]);

  const sorts: ReadonlyArray<{ value: ComplaintSort; label: string }> = [
    { value: "newest", label: t("complaints.filters.newest") },
    { value: "oldest", label: t("complaints.filters.oldest") },
    { value: "priority", label: t("complaints.filters.priorityFirst") },
  ];

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("complaints.filters.title")}
      snapPoints={["80%"]}
    >
      <SheetScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24 }}>
        <ChipGroup label={t("complaints.filters.priority")}>
          <GlassChoiceChip
            label={t("complaints.filters.any")}
            isSelected={draft.priority === ANY}
            onPress={() => setDraft((d) => ({ ...d, priority: ANY }))}
          />
          {COMPLAINT_PRIORITIES.map((p) => {
            const v = complaintPriorityVisual(p);
            return (
              <GlassChoiceChip
                key={p}
                label={t(v.labelKey)}
                icon={v.icon}
                isSelected={draft.priority === p}
                onPress={() => setDraft((d) => ({ ...d, priority: p }))}
              />
            );
          })}
        </ChipGroup>
        {categories.length > 0 ? (
          <ChipGroup label={t("complaints.filters.category")}>
            <GlassChoiceChip
              label={t("complaints.filters.any")}
              isSelected={draft.category === ANY}
              onPress={() => setDraft((d) => ({ ...d, category: ANY }))}
            />
            {categories.map((c) => (
              <GlassChoiceChip
                key={c.key}
                label={c.key === UNCATEGORISED || !c.name ? t("complaints.filters.uncategorised") : c.name}
                icon={categoryVisual(c.name).icon}
                isSelected={draft.category === c.key}
                onPress={() => setDraft((d) => ({ ...d, category: c.key }))}
              />
            ))}
          </ChipGroup>
        ) : null}
        <ChipGroup label={t("complaints.filters.sort")}>
          {sorts.map((s) => (
            <GlassChoiceChip
              key={s.value}
              label={s.label}
              isSelected={draft.sort === s.value}
              onPress={() => setDraft((d) => ({ ...d, sort: s.value }))}
            />
          ))}
        </ChipGroup>
        <View className="items-center gap-4">
          <GlowButton
            label={t("complaints.filters.apply")}
            onPress={() => {
              onApply(draft);
              onOpenChange(false);
            }}
          />
          <GlassLink
            label={t("complaints.filters.reset")}
            onPress={() => {
              onApply(DEFAULT_LIST_FILTERS);
              onOpenChange(false);
            }}
          />
        </View>
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Category ───────────────────────────────────────────────────────────────

/** "Default priority High · Target time 4 hours" (web category hint). */
export function categoryHint(category: ComplaintCategory, t: TFunction): string {
  const priority = t(complaintPriorityVisual(category.default_priority).labelKey);
  const sla = formatSla(category.sla_minutes, t);
  return sla
    ? t("complaints.form.categoryHintSla", { priority, sla })
    : t("complaints.form.categoryHint", { priority });
}

export function CategoryField({
  category,
  onPress,
  errorMessage,
  isDisabled,
}: {
  category: ComplaintCategory | null;
  onPress: () => void;
  errorMessage?: string | null;
  isDisabled?: boolean;
}) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const visual = categoryVisual(category?.name);
  return (
    <View className="gap-1.5">
      <Text variant="subhead" className="font-semibold">
        {t("complaints.form.category")}
        <Text variant="subhead" className="text-tone-danger">
          {" *"}
        </Text>
      </Text>
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={`${t("complaints.form.category")}: ${category?.name ?? t("complaints.form.categoryPick")}`}
        accessibilityHint={t("complaints.form.categoryHintA11y")}
        className={cx(
          "flex-row items-center gap-3 rounded-xl border bg-card px-3 active:opacity-70",
          errorMessage ? "border-tone-danger-border" : "border-border",
        )}
        style={[{ minHeight: 56 }, !errorMessage && inset.box]}
      >
        {category ? <IconWell icon={visual.icon} tone={visual.tone} size={32} /> : null}
        <View className="min-w-0 flex-1 py-2">
          <Text variant="body" className={category ? "font-medium" : "text-muted-foreground"} numberOfLines={1}>
            {category?.name ?? t("complaints.form.categoryPick")}
          </Text>
          {category ? (
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {categoryHint(category, t)}
            </Text>
          ) : null}
        </View>
        <ChevronDown size={18} color={muted} strokeWidth={2} />
      </Pressable>
      {category?.description ? (
        <Text variant="footnote" color="muted">
          {category.description}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text variant="footnote" className="text-tone-danger" accessibilityLiveRegion="polite">
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}

/** One category in the picker: tinted well, name, what it covers, priority / target time. */
function CategoryPickRow({
  category,
  isSelected,
  onPress,
}: {
  category: ComplaintCategory;
  isSelected: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const visual = categoryVisual(category.name);
  const glyph = useGlassToneGlyph(visual.tone);
  const hint = categoryHint(category, t);
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected, checked: isSelected }}
      accessibilityLabel={`${category.name}. ${category.description ?? ""} ${hint}`}
      className="flex-row items-start gap-3 rounded-2xl border px-3 py-3 active:opacity-70"
      // Subtle selected state (field fill + focus rim) so the row's inks keep
      // their contrast in both themes.
      style={{
        minHeight: 56,
        backgroundColor: isSelected ? c.fieldFill : "transparent",
        borderColor: isSelected ? c.fieldRimFocus : "transparent",
        boxShadow: isSelected ? `0px 0px 12px ${c.buttonAquaGlow}` : undefined,
      }}
    >
      <GlassIconWell icon={visual.icon} color={glyph.color} fill={glyph.fill} size={40} iconSize={22} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="body" className="font-semibold" style={{ color: c.ink }}>
          {category.name}
        </Text>
        {category.description ? (
          <Text variant="footnote" style={{ color: c.inkSecondary }}>
            {category.description}
          </Text>
        ) : null}
        <Text variant="caption1" style={{ color: c.inkTertiary }}>
          {hint}
        </Text>
      </View>
      {isSelected ? <Check size={22} color={c.accentInk} strokeWidth={2.4} /> : null}
    </Pressable>
  );
}

export function CategoryPickerSheet({
  isOpen,
  onOpenChange,
  categories,
  selectedId,
  onSelect,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  categories: readonly ComplaintCategory[];
  selectedId: string | null;
  onSelect: (category: ComplaintCategory) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("complaints.form.categoryPick")}
      description={t("complaints.form.categorySheetBody")}
      snapPoints={["85%"]}
    >
      <SheetScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View className="gap-1" accessibilityRole="radiogroup" accessibilityLabel={t("complaints.form.category")}>
          {categories.map((category) => (
            <CategoryPickRow
              key={category.id}
              category={category}
              isSelected={category.id === selectedId}
              onPress={() => {
                onSelect(category);
                onOpenChange(false);
              }}
            />
          ))}
        </View>
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Priority ───────────────────────────────────────────────────────────────

/**
 * Shown wherever a complaint is raised, in place of a priority picker (CMP1,
 * owner decision 2026-12-09): the database sets the priority on insert and no
 * one can change it later. With CMP1 deployed it comes from the title and
 * description (category default as the baseline); before that, from the
 * category default.
 */
export function PriorityAutoNote() {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const cmp1 = useBackendCapability("CMP1");
  return (
    <View className="flex-row items-start gap-2 px-1">
      <Sparkles size={16} color={primary} strokeWidth={2} />
      <Text variant="footnote" color="muted" className="flex-1">
        {cmp1.status === "available" ? t("complaints.form.priorityAuto") : t("complaints.form.priorityAutoCategory")}
      </Text>
    </View>
  );
}

// ─── Photos (form) ──────────────────────────────────────────────────────────

const THUMB = 92;

/**
 * Camera / library picking for a complaint's photos: appends up to `maxPhotos`,
 * toasts the too-large / unreadable / camera-denied cases. Shared by the
 * classic `PhotoPickerField` and the glass form.
 */
export function useComplaintPhotoPicking(
  photos: readonly PickedPhoto[],
  onChange: (next: PickedPhoto[]) => void,
  maxPhotos: number = MAX_COMPLAINT_PHOTOS,
) {
  const { t } = useTranslation();
  const notify = useNotify();
  const [isBusy, setBusy] = useState(false);
  const room = maxPhotos - photos.length;

  async function add(source: "camera" | "library") {
    if (isBusy || room <= 0) return;
    setBusy(true);
    try {
      if (source === "camera") {
        const taken = await capturePhoto();
        if (taken.length) onChange([...photos, ...taken].slice(0, maxPhotos));
      } else {
        const result = await pickPhotos(room);
        if (result.photos.length) onChange([...photos, ...result.photos].slice(0, maxPhotos));
        if (result.tooLarge > 0) notify.warning(t("complaints.photos.tooLarge", { count: result.tooLarge }));
        if (result.failed > 0) notify.warning(t("complaints.photos.unreadable", { count: result.failed }));
      }
    } catch (e) {
      if (e instanceof PhotoPickError && e.reason === "camera_denied") {
        notify.error(t("complaints.photos.cameraDenied"));
      } else if (e instanceof PhotoPickError && e.reason === "too_large") {
        notify.warning(t("complaints.photos.tooLarge", { count: 1 }));
      } else {
        notify.error(t("complaints.photos.unreadable", { count: 1 }));
      }
    } finally {
      setBusy(false);
    }
  }

  return { isBusy, room, add };
}

export function PhotoPickerField({
  photos,
  onChange,
  isDisabled,
  maxPhotos = MAX_COMPLAINT_PHOTOS,
}: {
  photos: readonly PickedPhoto[];
  onChange: (next: PickedPhoto[]) => void;
  isDisabled?: boolean;
  maxPhotos?: number;
}) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const { isBusy, room, add } = useComplaintPhotoPicking(photos, onChange, maxPhotos);

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text variant="subhead" className="font-semibold">
          {t("complaints.photos.label")}
        </Text>
        <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
          {t("complaints.photos.counter", { count: photos.length, max: maxPhotos })}
        </Text>
      </View>
      {photos.length > 0 ? (
        <View className="flex-row flex-wrap gap-3">
          {photos.map((p, i) => (
            <View key={p.id} style={[{ width: THUMB, height: THUMB }, inset.box]} className="overflow-hidden rounded-xl border border-border bg-surface-secondary">
              <Image
                source={{ uri: p.uri }}
                contentFit="cover"
                style={{ width: THUMB, height: THUMB }}
                accessible
                accessibilityRole="image"
                accessibilityLabel={t("complaints.photos.thumbLabel", { index: i + 1 })}
              />
              <Pressable
                onPress={() => {
                  haptics.selection();
                  onChange(photos.filter((x) => x.id !== p.id));
                }}
                disabled={isDisabled}
                accessibilityRole="button"
                accessibilityLabel={t("complaints.photos.remove", { index: i + 1 })}
                hitSlop={8}
                className="absolute right-0 top-0 items-center justify-center"
                style={{ width: 44, height: 44 }}
              >
                <View
                  className="items-center justify-center rounded-full"
                  style={{ width: 26, height: 26, backgroundColor: mediaOverlay.scrim }}
                >
                  <X size={16} color={mediaOverlay.foreground} strokeWidth={2.4} />
                </View>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {room > 0 ? (
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={t("complaints.photos.takePhoto")}
              icon={Camera}
              variant="outline"
              isFullWidth
              isDisabled={isDisabled || isBusy}
              onPress={() => void add("camera")}
            />
          </View>
          <View className="flex-1">
            <Button
              label={t("complaints.photos.choose")}
              icon={ImagePlus}
              variant="outline"
              isFullWidth
              isDisabled={isDisabled || isBusy}
              onPress={() => void add("library")}
            />
          </View>
        </View>
      ) : null}
      {isBusy ? (
        <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
          <ActivityIndicator color={muted} />
          <Text variant="footnote" color="muted">
            {t("complaints.photos.preparing")}
          </Text>
        </View>
      ) : (
        <Text variant="footnote" color="muted">
          {t("complaints.photos.help", { max: maxPhotos })}
        </Text>
      )}
    </View>
  );
}

/**
 * "Add photos" to an existing complaint (contract §5.2 B10 fallback: the
 * first photo failed and the complaint was kept). Shared by the student and
 * the parent detail; RLS decides who may attach (student own / B14 parent
 * creator).
 */
export function AddComplaintPhotosSheet({
  complaint,
  existingCount,
  isOpen,
  onOpenChange,
}: {
  complaint: { id: string; tenant_id: string; property_id: string };
  existingCount: number;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const add = useAddComplaintPhotos(complaint, existingCount);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const room = Math.max(0, MAX_COMPLAINT_PHOTOS - existingCount);

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!add.isPending) onOpenChange(open);
      }}
      title={t("complaints.photos.addTitle")}
      description={t("complaints.photos.addBody", { count: room })}
      snapPoints={["70%"]}
      hasCloseButton={!add.isPending}
    >
      <SheetScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <PhotoPickerField photos={photos} onChange={setPhotos} maxPhotos={room} isDisabled={add.isPending} />
        {error ? <Banner tone="danger" icon={CircleAlert} description={error} /> : null}
        <Button
          label={t("complaints.photos.upload")}
          icon={Upload}
          size="lg"
          isFullWidth
          isLoading={add.isPending}
          isDisabled={photos.length === 0}
          onPress={() => {
            setError(null);
            add.mutate(photos, {
              onSuccess: (r) => {
                if (r.failed > 0) {
                  haptics.warning();
                  notify.warning(t("complaints.photos.partial", { count: r.failed }));
                } else {
                  haptics.success();
                  notify.success(t("complaints.photos.added", { count: r.added }));
                }
                setPhotos([]);
                onOpenChange(false);
              },
              onError: (e) => {
                haptics.error();
                setError(complaintErrorMessage(e, t, "complaints.photos.uploadFailed"));
              },
            });
          }}
        />
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Photos (detail) ────────────────────────────────────────────────────────

function ComplaintPhotoThumb({
  scopeId,
  photo,
  index,
  onOpen,
}: {
  scopeId: string;
  photo: ComplaintAttachment;
  index: number;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const url = useComplaintPhotoUrl(scopeId, photo.id);
  const [hasFailed, setFailed] = useState(false);
  const isBroken = url.isError || hasFailed;
  return (
    <Pressable
      onPress={() => {
        if (isBroken) {
          setFailed(false);
          void url.refetch();
          return;
        }
        onOpen();
      }}
      accessibilityRole={isBroken ? "button" : "imagebutton"}
      accessibilityLabel={
        isBroken ? t("complaints.photos.retryThumb", { index: index + 1 }) : t("complaints.photos.openThumb", { index: index + 1 })
      }
      className="overflow-hidden rounded-xl border border-border bg-surface-secondary active:opacity-80"
      style={{ width: THUMB, height: THUMB }}
    >
      {isBroken ? (
        <View className="flex-1 items-center justify-center gap-1">
          <ImageOff size={22} color={muted} strokeWidth={1.8} />
          <Text variant="caption2" color="muted">
            {t("common.retry")}
          </Text>
        </View>
      ) : url.data ? (
        <Image
          source={{ uri: url.data, cacheKey: `complaint-media-${photo.id}` }}
          cachePolicy="memory"
          contentFit="cover"
          style={{ width: THUMB, height: THUMB }}
          onError={() => setFailed(true)}
        />
      ) : (
        <Skeleton className="h-full w-full rounded-none" />
      )}
    </Pressable>
  );
}

export function ComplaintPhotoGrid({
  scopeId,
  photos,
  isLoading,
  isError,
  onRetry,
  onOpen,
  footer,
}: {
  scopeId: string;
  photos: readonly ComplaintAttachment[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onOpen: (index: number) => void;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  if (!isLoading && !isError && photos.length === 0 && !footer) return null;
  return (
    <Card className="gap-3 p-5">
      <Text variant="headline">{t("complaints.photos.title")}</Text>
      {isLoading ? (
        <View className="flex-row gap-3" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-[92px] w-[92px] rounded-xl" />
          <Skeleton className="h-[92px] w-[92px] rounded-xl" />
        </View>
      ) : isError ? (
        <Banner
          tone="danger"
          icon={CircleAlert}
          description={t("complaints.photos.listFailed")}
          action={{ label: t("common.retry"), onPress: onRetry }}
        />
      ) : photos.length === 0 ? (
        <Text variant="subhead" color="muted">
          {t("complaints.photos.none")}
        </Text>
      ) : (
        <View className="flex-row flex-wrap gap-3">
          {photos.map((p, i) => (
            <ComplaintPhotoThumb key={p.id} scopeId={scopeId} photo={p} index={i} onOpen={() => onOpen(i)} />
          ))}
        </View>
      )}
      {footer}
    </Card>
  );
}

// ─── Conversation ───────────────────────────────────────────────────────────

function CommentBubble({
  comment,
  isMine,
  fmt,
}: {
  comment: ComplaintComment;
  isMine: boolean;
  fmt: Formatters;
}) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const roleKey = authorRoleKey(comment.author_role);
  const author = isMine
    ? t("complaints.chat.you")
    : comment.is_anonymous_author
      ? t("complaints.chat.anonymous")
      : [comment.author_full_name?.trim(), roleKey ? t(roleKey) : null].filter(Boolean).join(" · ") ||
        t("complaints.chat.team");
  const when = `${fmt.dayMonth(comment.created_at)}, ${fmt.time(comment.created_at)}`;
  return (
    <View className={cx("max-w-[85%] gap-1", isMine ? "self-end items-end" : "self-start items-start")}>
      <Text variant="caption1" color="muted" className="px-1">
        {author}
      </Text>
      <View
        className={cx(
          "rounded-2xl border px-3.5 py-2.5",
          isMine ? "rounded-br-md border-tone-brand-border bg-tone-brand-bg" : "rounded-bl-md border-border bg-surface-secondary",
        )}
        style={isMine ? inset.selected : inset.box}
        accessible
        accessibilityLabel={`${author}, ${when}: ${comment.body}`}
      >
        <Text variant="body" selectable>
          {comment.body}
        </Text>
      </View>
      <Text variant="caption2" color="muted" className="px-1" style={{ fontVariant: ["tabular-nums"] }}>
        {when}
      </Text>
    </View>
  );
}

export function ComplaintConversation({
  complaint,
  studentId,
  userId,
  canWrite,
  isPolling,
  fmt,
}: {
  complaint: StudentComplaint;
  studentId: string;
  userId: string | null;
  canWrite: boolean;
  isPolling: boolean;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const brand = useCSSColor("primary");
  const comments = useComplaintComments(studentId, complaint.id, isPolling);
  const send = useAddComplaintComment(complaint);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rows = comments.data ?? [];
  // Web: the student can write while the complaint is not CLOSED / CANCELLED.
  const isOpenForReplies = complaint.status !== "CLOSED" && complaint.status !== "CANCELLED";

  function onSend() {
    if (send.isPending) return;
    const parsed = complaintCommentSchema.safeParse({ body });
    if (!parsed.success) {
      setError(t(parsed.error.issues[0]?.message ?? "complaints.chat.errors.empty"));
      haptics.warning();
      return;
    }
    setError(null);
    send.mutate(
      { body: parsed.data.body },
      {
        onSuccess: () => {
          haptics.success();
          setBody("");
          notify.success(t("complaints.chat.sent"));
        },
        onError: (e) => {
          haptics.error();
          setError(complaintErrorMessage(e, t, "complaints.chat.errors.send"));
        },
      },
    );
  }

  return (
    <Card className="gap-4 p-5">
      <View className="flex-row items-center gap-2">
        <MessageSquare size={18} color={brand} strokeWidth={2} />
        <Text variant="headline" className="flex-1">
          {t("complaints.chat.title")}
        </Text>
        {rows.length > 0 ? (
          <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {fmt.count(rows.length)}
          </Text>
        ) : null}
      </View>

      {comments.isLoading ? (
        <View className="gap-3" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-14 w-3/4 rounded-2xl" />
          <Skeleton className="h-14 w-2/3 self-end rounded-2xl" />
        </View>
      ) : comments.isError && !comments.data ? (
        <Banner
          tone="danger"
          icon={CircleAlert}
          description={t("complaints.chat.loadFailed")}
          action={{ label: t("common.retry"), onPress: () => void comments.refetch() }}
        />
      ) : rows.length === 0 ? (
        <Text variant="subhead" color="muted">
          {canWrite && isOpenForReplies ? t("complaints.chat.emptyCanWrite") : t("complaints.chat.empty")}
        </Text>
      ) : (
        <View className="gap-3" accessibilityRole="list">
          {rows.map((c) => (
            <CommentBubble key={c.id} comment={c} isMine={isOwnComment(c, userId)} fmt={fmt} />
          ))}
        </View>
      )}

      {canWrite && isOpenForReplies ? (
        <View className="gap-2">
          <KeyboardAwareField>
            {({ onFocus }) => (
              <TextInputField
                label={t("complaints.chat.composerLabel")}
                placeholder={t("complaints.chat.placeholder")}
                value={body}
                onChangeText={(v) => {
                  setBody(v);
                  if (error) setError(null);
                }}
                onFocus={onFocus}
                errorMessage={error}
                maxLength={COMPLAINT_COMMENT_MAX}
                minLines={2}
                multiline
              />
            )}
          </KeyboardAwareField>
          <View className="flex-row items-center justify-between gap-3">
            <Text variant="caption1" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {`${body.length}/${COMPLAINT_COMMENT_MAX}`}
            </Text>
            <Button
              label={t("complaints.chat.send")}
              icon={Send}
              size="md"
              isLoading={send.isPending}
              isDisabled={body.trim().length === 0}
              onPress={onSend}
            />
          </View>
        </View>
      ) : !canWrite ? (
        <Text variant="footnote" color="muted">
          {t("complaints.chat.viewOnly")}
        </Text>
      ) : (
        <Text variant="footnote" color="muted">
          {t("complaints.chat.closed")}
        </Text>
      )}
    </Card>
  );
}

// ─── Rating ─────────────────────────────────────────────────────────────────

const RATING_WORD_KEYS = ["", "poor", "fair", "good", "veryGood", "excellent"] as const;

export function StarRow({
  value,
  onChange,
  size = 34,
}: {
  value: number;
  onChange?: (next: number) => void;
  size?: number;
}) {
  const { t } = useTranslation();
  const warning = useToneColors("warning");
  const empty = useCSSColor("border");
  return (
    <View
      className="flex-row items-center"
      accessibilityRole={onChange ? "radiogroup" : undefined}
      accessible={!onChange}
      accessibilityLabel={onChange ? t("complaints.rating.starsLabel") : t("complaints.rating.ratedA11y", { count: value })}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const isFilled = n <= value;
        const icon = (
          <Star size={size * 0.75} color={isFilled ? warning.fg : empty} fill={isFilled ? warning.fg : "transparent"} strokeWidth={1.8} />
        );
        if (!onChange) {
          return (
            <View key={n} style={{ padding: 2 }}>
              {icon}
            </View>
          );
        }
        const word = RATING_WORD_KEYS[n] ?? "";
        return (
          <Pressable
            key={n}
            onPress={() => {
              haptics.selection();
              onChange(n);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === n, checked: value === n }}
            accessibilityLabel={t("complaints.rating.starA11y", { count: n, word: t(`complaints.rating.words.${word}`) })}
            className="items-center justify-center active:opacity-70"
            style={{ width: 48, height: 48 }}
          >
            {icon}
          </Pressable>
        );
      })}
    </View>
  );
}

export function ComplaintRatingCard({
  complaint,
  canWrite,
}: {
  complaint: StudentComplaint;
  canWrite: boolean;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const rate = useRateComplaint(complaint.id);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (complaint.rating != null) {
    const word = RATING_WORD_KEYS[complaint.rating] ?? "";
    return (
      <Card className="gap-2 p-5">
        <Text variant="headline">{t("complaints.rating.yours")}</Text>
        <View className="flex-row items-center gap-2">
          <StarRow value={complaint.rating} size={28} />
          {word ? (
            <Text variant="subhead" className="font-semibold">
              {t(`complaints.rating.words.${word}`)}
            </Text>
          ) : null}
        </View>
        {complaint.rating_comment ? (
          <Text variant="subhead" color="muted">
            {complaint.rating_comment}
          </Text>
        ) : null}
      </Card>
    );
  }

  if (!canWrite || (complaint.status !== "RESOLVED" && complaint.status !== "CLOSED")) return null;

  const word = RATING_WORD_KEYS[stars] ?? "";

  return (
    <Card className="gap-3 p-5">
      <View className="gap-1">
        <Text variant="headline">{t("complaints.rating.title")}</Text>
        <Text variant="subhead" color="muted">
          {t("complaints.rating.body")}
        </Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        <StarRow
          value={stars}
          onChange={(n) => {
            setStars(n);
            setError(null);
          }}
        />
        {word ? (
          <Text variant="subhead" className="font-semibold" accessibilityLiveRegion="polite">
            {t(`complaints.rating.words.${word}`)}
          </Text>
        ) : null}
      </View>
      <KeyboardAwareField>
        {({ onFocus }) => (
          <TextInputField
            label={t("complaints.rating.commentLabel")}
            description={t("common.optional")}
            placeholder={t("complaints.rating.commentPlaceholder")}
            value={comment}
            onChangeText={setComment}
            onFocus={onFocus}
            maxLength={COMPLAINT_RATING_COMMENT_MAX}
            minLines={2}
            multiline
          />
        )}
      </KeyboardAwareField>
      {error ? <Banner tone="danger" icon={CircleX} description={error} /> : null}
      <Button
        label={t("complaints.rating.submit")}
        icon={Star}
        size="lg"
        isFullWidth
        isLoading={rate.isPending}
        isDisabled={stars === 0}
        onPress={() => {
          if (stars < 1) {
            setError(t("complaints.rating.errors.pick"));
            haptics.warning();
            return;
          }
          rate.mutate(
            { rating: stars, comment },
            {
              onSuccess: () => {
                haptics.success();
                notify.success(t("complaints.rating.thanks"));
              },
              onError: (e) => {
                haptics.error();
                setError(complaintErrorMessage(e, t, "complaints.rating.errors.failed"));
              },
            },
          );
        }}
      />
    </Card>
  );
}

// ─── Reopen ─────────────────────────────────────────────────────────────────

export function ReopenComplaintSheet({
  complaint,
  isOpen,
  onOpenChange,
  timeLeft,
}: {
  complaint: StudentComplaint;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  timeLeft: string | null;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const reopen = useReopenComplaint(complaint);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) setError(null);
  }, [isOpen]);

  function onConfirm() {
    if (reopen.isPending) return;
    const parsed = complaintCommentSchema.safeParse({ body: reason });
    if (!parsed.success) {
      setError(t(parsed.error.issues[0]?.message === "complaints.chat.errors.tooLong" ? "complaints.chat.errors.tooLong" : "complaints.reopen.errors.reason"));
      haptics.warning();
      return;
    }
    setError(null);
    reopen.mutate(
      { reason: parsed.data.body },
      {
        onSuccess: (r) => {
          haptics.success();
          if (r.isReasonSaved) notify.success(t("complaints.reopen.done"));
          else notify.warning(t("complaints.reopen.doneNoReason"));
          setReason("");
          onOpenChange(false);
        },
        onError: (e) => {
          haptics.error();
          setError(complaintErrorMessage(e, t, "complaints.reopen.errors.failed"));
        },
      },
    );
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!reopen.isPending) onOpenChange(open);
      }}
      title={t("complaints.reopen.title")}
      description={timeLeft ? t("complaints.reopen.bodyLeft", { time: timeLeft }) : t("complaints.reopen.body")}
      snapPoints={["70%"]}
      hasCloseButton={!reopen.isPending}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <TextInputField
          label={t("complaints.reopen.reasonLabel")}
          placeholder={t("complaints.reopen.reasonPlaceholder")}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            if (error) setError(null);
          }}
          errorMessage={error}
          isRequired
          maxLength={COMPLAINT_COMMENT_MAX}
          minLines={3}
          multiline
        />
        <Button
          label={t("complaints.reopen.confirm")}
          icon={RotateCcw}
          size="lg"
          isFullWidth
          isLoading={reopen.isPending}
          onPress={onConfirm}
        />
        <Button
          label={t("common.cancel")}
          variant="ghost"
          size="lg"
          isFullWidth
          isDisabled={reopen.isPending}
          onPress={() => onOpenChange(false)}
        />
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Help ───────────────────────────────────────────────────────────────────

export function OfficeContactCard({ propertyId }: { propertyId: string | null }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const contact = useOfficeContact(propertyId);
  const open = (url: string) => {
    void Linking.openURL(url).catch(() => notify.error(t("complaints.help.openFailed")));
  };

  if (contact.isLoading) {
    return (
      <Card padded={false} accessibilityLabel={t("common.loading")}>
        <SkeletonListRow />
        <SkeletonListRow />
      </Card>
    );
  }
  if (contact.isError) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("complaints.help.contactFailed")}
          action={{ label: t("common.retry"), onPress: () => void contact.refetch() }}
          isCompact
        />
      </Card>
    );
  }
  const c = contact.data;
  if (!c || (!c.phone && !c.email)) {
    return (
      <Card>
        <Text variant="subhead" color="muted">
          {t("complaints.help.noContact")}
        </Text>
      </Card>
    );
  }
  return (
    <Card padded={false}>
      {c.phone ? (
        <ListRow
          leading={<IconWell icon={Phone} tone="success" size={36} />}
          title={t("complaints.help.call")}
          subtitle={c.phone}
          onPress={() => open(telUrl(c.phone ?? ""))}
          accessibilityHint={t("complaints.help.callHint", { name: c.name })}
        />
      ) : null}
      {c.phone && c.email ? <ListSeparator /> : null}
      {c.email ? (
        <ListRow
          leading={<IconWell icon={Mail} tone="info" size={36} />}
          title={t("complaints.help.email")}
          subtitle={c.email}
          onPress={() => open(`mailto:${c.email ?? ""}`)}
          accessibilityHint={t("complaints.help.emailHint", { name: c.name })}
        />
      ) : null}
    </Card>
  );
}

function ResolutionTimes({ propertyId, canWrite }: { propertyId: string | null; canWrite: boolean }) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const categories = useComplaintCategories(propertyId);
  const muted = useCSSColor("mutedForeground");
  const rows = (categories.data ?? []).filter((c) => c.sla_minutes > 0);
  return (
    <View className="gap-2">
      <Text variant="subhead" color="muted">
        {t("complaints.faq.timeBody")}
      </Text>
      {categories.isLoading ? (
        <View className="gap-2" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-3/4" />
        </View>
      ) : categories.isError ? (
        <Banner
          tone="danger"
          icon={CircleAlert}
          description={t("complaints.faq.timeFailed")}
          action={{ label: t("common.retry"), onPress: () => void categories.refetch() }}
        />
      ) : rows.length > 0 ? (
        <View className="overflow-hidden rounded-xl border border-border" style={inset.box}>
          {rows.map((c, i) => {
            const Icon = categoryVisual(c.name).icon;
            const sla = formatSla(c.sla_minutes, t) ?? "";
            return (
              <View
                key={c.id}
                className={cx("flex-row items-center justify-between gap-3 px-3 py-2", i > 0 && "border-t border-border")}
                style={inset.line}
                accessible
                accessibilityLabel={`${c.name}: ${sla}`}
              >
                <View className="min-w-0 flex-1 flex-row items-center gap-2">
                  <Icon size={16} color={muted} strokeWidth={2} />
                  <Text variant="subhead" className="min-w-0 flex-1">
                    {c.name}
                  </Text>
                </View>
                <Text variant="subhead" className="font-medium">
                  {sla}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text variant="subhead" color="muted">
          {t("complaints.faq.timeNone")}
        </Text>
      )}
      <Text variant="subhead" color="muted">
        {canWrite ? t("complaints.faq.timeTailWrite") : t("complaints.faq.timeTailView")}
      </Text>
    </View>
  );
}

function FaqItem({
  icon: Icon,
  question,
  children,
  isOpen,
  onToggle,
}: {
  icon: LucideIcon;
  question: string;
  children: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const inset = useInsetSurface();
  const brand = useCSSColor("primary");
  const muted = useCSSColor("mutedForeground");
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <View className="rounded-xl border border-border bg-surface-secondary" style={inset.box}>
      <Pressable
        onPress={() => {
          haptics.selection();
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        accessibilityLabel={question}
        className="flex-row items-center gap-3 px-3 active:opacity-70"
        style={{ minHeight: 52 }}
      >
        <Icon size={18} color={brand} strokeWidth={2} />
        <Text variant="subhead" className="min-w-0 flex-1 py-3 font-medium">
          {question}
        </Text>
        <Chevron size={18} color={muted} strokeWidth={2} />
      </Pressable>
      {isOpen ? <View className="gap-2 px-3 pb-3 pl-10">{children}</View> : null}
    </View>
  );
}

function FaqText({ children }: { children: string }) {
  return (
    <Text variant="subhead" color="muted">
      {children}
    </Text>
  );
}

/** Web HelpFaq: answers follow the student's write access (the KYC mode never shows: the screen is KYC-gated). */
export function ComplaintFaq({ propertyId, canWrite }: { propertyId: string | null; canWrite: boolean }) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>("raise");
  const mode = canWrite ? "write" : "view";
  const entries = useMemo(
    () =>
      [
        {
          id: "raise",
          icon: FilePlus2,
          question: t("complaints.faq.raiseQ"),
          body: (
            <>
              <FaqText>{t("complaints.faq.raiseA", { max: MAX_COMPLAINT_PHOTOS })}</FaqText>
              <FaqText>{t("complaints.faq.raiseRoom")}</FaqText>
              {mode === "view" ? <FaqText>{t("complaints.faq.raiseView")}</FaqText> : null}
            </>
          ),
        },
        {
          id: "handled",
          icon: Users,
          question: t("complaints.faq.handledQ"),
          body: (
            <>
              <FaqText>{t("complaints.faq.handledA")}</FaqText>
              <FaqText>{t("complaints.faq.handledB")}</FaqText>
            </>
          ),
        },
        {
          id: "updates",
          icon: Bell,
          question: t("complaints.faq.updatesQ"),
          body: (
            <>
              <FaqText>{t("complaints.faq.updatesA")}</FaqText>
              <FaqText>{mode === "write" ? t("complaints.faq.updatesWrite") : t("complaints.faq.updatesView")}</FaqText>
            </>
          ),
        },
        {
          id: "time",
          icon: Clock,
          question: t("complaints.faq.timeQ"),
          body: <ResolutionTimes propertyId={propertyId} canWrite={canWrite} />,
        },
        {
          id: "reopen",
          icon: RotateCcw,
          question: t("complaints.faq.reopenQ"),
          body: <FaqText>{mode === "write" ? t("complaints.faq.reopenWrite") : t("complaints.faq.reopenView")}</FaqText>,
        },
        {
          id: "rate",
          icon: Star,
          question: t("complaints.faq.rateQ"),
          body: <FaqText>{mode === "write" ? t("complaints.faq.rateWrite") : t("complaints.faq.rateView")}</FaqText>,
        },
        {
          id: "anonymous",
          icon: EyeOff,
          question: t("complaints.faq.anonymousQ"),
          body: (
            <FaqText>{mode === "write" ? t("complaints.faq.anonymousWrite") : t("complaints.faq.anonymousView")}</FaqText>
          ),
        },
      ] as const,
    [canWrite, mode, propertyId, t],
  );

  return (
    <View className="gap-2">
      {mode === "view" ? <Banner tone="neutral" icon={Eye} description={t("complaints.viewOnly")} /> : null}
      {entries.map((e) => (
        <FaqItem
          key={e.id}
          icon={e.icon}
          question={e.question}
          isOpen={openId === e.id}
          onToggle={() => setOpenId((cur) => (cur === e.id ? null : e.id))}
        >
          {e.body}
        </FaqItem>
      ))}
    </View>
  );
}

/** "Not sure which category?" tip pointing at the catch-all category (web OtherCategoryHint). */
export function OtherCategoryHint({ name, onPress }: { name: string; onPress?: () => void }) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const brand = useCSSColor("primary");
  const body = (
    <View className="flex-row items-center gap-3">
      <CircleAlert size={22} color={brand} strokeWidth={2} />
      <View className="min-w-0 flex-1">
        <Text variant="subhead" className="font-semibold">
          {t("complaints.help.otherTitle")}
        </Text>
        <Text variant="footnote" color="muted">
          {t("complaints.help.otherBody", { name })}
        </Text>
      </View>
      {onPress ? <ChevronRight size={18} color={muted} strokeWidth={2} /> : null}
    </View>
  );
  if (!onPress) {
    return <View className="rounded-card border border-tone-brand-border bg-tone-brand-bg p-4">{body}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t("complaints.help.otherTitle")} ${t("complaints.help.otherBody", { name })}`}
      className="rounded-card border border-tone-brand-border bg-tone-brand-bg p-4 active:opacity-80"
      style={{ minHeight: 44 }}
    >
      {body}
    </Pressable>
  );
}
