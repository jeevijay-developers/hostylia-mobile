/**
 * Glass fields of the student "New complaint" form (mockup 14):
 * - `ComplaintCategorySelect`: "Category" select (layers glyph) showing the
 *   chosen category, its description and default priority / target time.
 * - `ComplaintLocationField`: read-only "Location": the block / room / bed
 *   tagged from the open allocation (generic when it has no bed row), or the
 *   hostel when there is none.
 * - `ComplaintPhotoTiles`: "Add photos (optional)": thumbnails with remove
 *   buttons + the dashed "Add photo" tile, which offers camera or library.
 * - `ComplaintPriorityNote`: "Priority is set automatically" (CMP1-aware).
 */
import { Image } from "expo-image";
import { Camera, ImageIcon, ImagePlus, Layers, MapPin, Sparkles, X } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import {
  DashedAddTile,
  GlassFieldLabel,
  GlassFieldMessage,
  GlassFieldShell,
  GlassList,
  GlassListItem,
  GlassNote,
  GlassSelectField,
  haptics,
  Sheet,
} from "@/design";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { StudentSelf } from "@/lib/student-queries";
import { mediaOverlay } from "@/theme/tokens";
import { useGlassUi } from "@/theme/use-theme-colors";

import { categoryHint, useComplaintPhotoPicking } from "../components";
import { complaintLocation, MAX_COMPLAINT_PHOTOS, type ComplaintCategory } from "../model";
import type { PickedPhoto } from "../photos";

// ─── Category ───────────────────────────────────────────────────────────────

export function ComplaintCategorySelect({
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
  const { t } = useTranslation();
  const details = category ? [category.description, categoryHint(category, t)].filter(Boolean).join("\n") : undefined;
  return (
    <GlassSelectField
      label={t("complaints.form.category")}
      labelIcon={Layers}
      value={category?.name}
      placeholder={t("complaints.form.categoryPick")}
      onPress={onPress}
      description={details}
      errorMessage={errorMessage}
      isDisabled={isDisabled}
      isRequired
      accessibilityLabel={`${t("design.glass.requiredA11y", { label: t("complaints.form.category") })}: ${category?.name ?? t("complaints.form.categoryPick")}`}
      accessibilityHint={t("complaints.form.categoryHintA11y")}
    />
  );
}

// ─── Location ───────────────────────────────────────────────────────────────

/** Read-only: the complaint is tagged with the open allocation (or the property). */
export function ComplaintLocationField({ allocation }: { allocation: StudentSelf["allocation"] }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const label = t("complaints.detail.location");
  const beds = allocation?.beds;
  const tagged = beds
    ? complaintLocation({ block_name: beds.blocks?.name ?? null, room_number: beds.rooms?.room_number ?? null }, beds.code, t)
    : null;
  // Value and note follow the same condition: with an allocation the block /
  // room are sent even when the bed row (and so the names) is missing.
  const value = allocation
    ? (tagged ?? t("complaints.form.locationFromAllocation"))
    : t("complaints.detail.propertyWide");
  return (
    <View style={styles.field}>
      <GlassFieldLabel label={label} icon={MapPin} />
      <View accessible accessibilityLabel={`${label}: ${value}`}>
        <GlassFieldShell>
          <MapPin size={24} color={c.accentInk} strokeWidth={1.8} />
          <Text style={[styles.value, { color: c.ink }]} numberOfLines={2} maxFontSizeMultiplier={1.4}>
            {value}
          </Text>
        </GlassFieldShell>
      </View>
      <GlassFieldMessage description={allocation ? t("complaints.form.roomTagged") : t("complaints.form.noAllocation")} />
    </View>
  );
}

// ─── Photos ─────────────────────────────────────────────────────────────────

const TILE_SIZE = 104;

function PhotoThumb({
  photo,
  index,
  onRemove,
  isDisabled,
}: {
  photo: PickedPhoto;
  index: number;
  onRemove: () => void;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={[styles.thumb, { borderColor: c.fieldRim, backgroundColor: c.fieldFill }]}>
      <Image
        source={{ uri: photo.uri }}
        contentFit="cover"
        style={styles.thumbImage}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t("complaints.photos.thumbLabel", { index: index + 1 })}
      />
      <Pressable
        onPress={() => {
          haptics.selection();
          onRemove();
        }}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={t("complaints.photos.remove", { index: index + 1 })}
        hitSlop={8}
        style={styles.remove}
      >
        <View style={[styles.removeDisc, { backgroundColor: mediaOverlay.scrim }]}>
          <X size={16} color={mediaOverlay.foreground} strokeWidth={2.4} />
        </View>
      </Pressable>
    </View>
  );
}

/** Camera or library, from the dashed tile. */
function PhotoSourceSheet({
  isOpen,
  onOpenChange,
  onPick,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (source: "camera" | "library") => void;
}) {
  const { t } = useTranslation();
  const pick = (source: "camera" | "library") => {
    onOpenChange(false);
    onPick(source);
  };
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={t("complaints.photos.addTitle")}>
      <GlassList>
        <GlassListItem icon={Camera} title={t("complaints.photos.takePhoto")} onPress={() => pick("camera")} />
        <GlassListItem icon={ImagePlus} title={t("complaints.photos.choose")} onPress={() => pick("library")} />
      </GlassList>
    </Sheet>
  );
}

export function ComplaintPhotoTiles({
  photos,
  onChange,
  isDisabled,
}: {
  photos: readonly PickedPhoto[];
  onChange: (next: PickedPhoto[]) => void;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const [isSourceOpen, setSourceOpen] = useState(false);
  const { isBusy, room, add } = useComplaintPhotoPicking(photos, onChange, MAX_COMPLAINT_PHOTOS);
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <View style={styles.flex}>
          <GlassFieldLabel label={t("complaints.photos.addCta")} icon={ImageIcon} isOptional />
        </View>
        <Text style={[styles.counter, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.3}>
          {t("complaints.photos.counter", { count: photos.length, max: MAX_COMPLAINT_PHOTOS })}
        </Text>
      </View>
      <View style={styles.tiles}>
        {photos.map((photo, i) => (
          <PhotoThumb
            key={photo.id}
            photo={photo}
            index={i}
            isDisabled={isDisabled}
            onRemove={() => onChange(photos.filter((x) => x.id !== photo.id))}
          />
        ))}
        {room > 0 ? (
          <DashedAddTile
            onPress={() => setSourceOpen(true)}
            isDisabled={isDisabled || isBusy}
            accessibilityHint={t("complaints.photos.help", { max: MAX_COMPLAINT_PHOTOS })}
          />
        ) : null}
      </View>
      {isBusy ? (
        <View style={styles.busy} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.accentInk} />
          <Text style={[styles.counter, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
            {t("complaints.photos.preparing")}
          </Text>
        </View>
      ) : (
        <GlassFieldMessage description={t("complaints.photos.help", { max: MAX_COMPLAINT_PHOTOS })} />
      )}
      <PhotoSourceSheet isOpen={isSourceOpen} onOpenChange={setSourceOpen} onPick={(source) => void add(source)} />
    </View>
  );
}

// ─── Priority ───────────────────────────────────────────────────────────────

/**
 * In place of a priority picker (CMP1): the database sets the priority on
 * insert, from the description when CMP1 is deployed, else the category.
 */
export function ComplaintPriorityNote() {
  const { t } = useTranslation();
  const cmp1 = useBackendCapability("CMP1");
  return (
    <GlassNote icon={Sparkles}>
      {cmp1.status === "available" ? t("complaints.form.priorityAuto") : t("complaints.form.priorityAutoCategory")}
    </GlassNote>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  field: { gap: 10 },
  value: { flex: 1, fontSize: 14.4, lineHeight: 18.4, fontWeight: "600", paddingVertical: 12 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  counter: { fontSize: 11.2, lineHeight: 15.2, fontVariant: ["tabular-nums"] },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  thumb: { width: TILE_SIZE, height: TILE_SIZE, borderRadius: 16, borderWidth: 1, overflow: "hidden", borderCurve: "continuous" },
  thumbImage: { width: TILE_SIZE, height: TILE_SIZE },
  remove: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  removeDisc: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  busy: { flexDirection: "row", alignItems: "center", gap: 8 },
});
