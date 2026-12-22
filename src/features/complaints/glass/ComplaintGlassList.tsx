/**
 * Glass complaint list pieces (student Complaints tab):
 * - `ComplaintStatusChip` / `ComplaintPriorityChip`: glass status / priority capsules.
 * - `ComplaintGlassRow`: category well | divider | title, status chip,
 *   "number · category", raised date | chevron.
 * - `ComplaintGlassList`: the filtered complaints in one frosted list.
 * - `ComplaintsGlassSkeleton`: first-load placeholder.
 */
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  FrostCard,
  GlassChevron,
  GlassChip,
  GlassIconWell,
  GlassList,
  GlassSkeletonCard,
  glassChipTone,
  haptics,
  SkeletonListRow,
  useGlassInk,
  useGlassToneGlyph,
} from "@/design";
import type { Formatters } from "@/lib/format";
import { useGlassUi } from "@/theme/use-theme-colors";

import {
  categoryVisual,
  complaintPriorityVisual,
  complaintStatusVisual,
  type ComplaintAudience,
  type StudentComplaint,
} from "../model";

export function ComplaintStatusChip({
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
  return <GlassChip tone={glassChipTone(v.tone)} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function ComplaintPriorityChip({ priority, size = "sm" }: { priority: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = complaintPriorityVisual(priority);
  return <GlassChip tone={glassChipTone(v.tone)} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

function ComplaintGlassRow({
  complaint,
  fmt,
  onPress,
}: {
  complaint: StudentComplaint;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const category = categoryVisual(complaint.category_name);
  const glyph = useGlassToneGlyph(category.tone);
  const status = complaintStatusVisual(complaint.status);
  const title = complaint.title || t("complaints.untitled");
  const number = complaint.complaint_number || t("complaints.numberFallback");
  const subtitle = complaint.category_name ? `${number} · ${complaint.category_name}` : number;
  const raised = t("complaints.list.raisedOn", { date: fmt.dayMonth(complaint.created_at) });
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={[title, t(status.labelKey), subtitle, raised].join(", ")}
      accessibilityHint={t("complaints.list.openHint")}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <GlassIconWell icon={category.icon} color={glyph.color} fill={glyph.fill} size={52} iconSize={28} />
      <View style={[styles.divider, { backgroundColor: c.divider }]} />
      <View style={styles.text}>
        <Text style={[styles.title, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        <ComplaintStatusChip status={complaint.status} />
        <Text style={[styles.subtitle, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {subtitle}
        </Text>
        <Text style={[styles.meta, { color: c.inkTertiary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {raised}
        </Text>
      </View>
      <GlassChevron />
    </Pressable>
  );
}

export function ComplaintGlassList({
  complaints,
  fmt,
  onOpen,
}: {
  complaints: readonly StudentComplaint[];
  fmt: Formatters;
  onOpen: (id: string) => void;
}) {
  return (
    <GlassList>
      {complaints.map((complaint) => (
        <ComplaintGlassRow key={complaint.id} complaint={complaint} fmt={fmt} onPress={() => onOpen(complaint.id)} />
      ))}
    </GlassList>
  );
}

export function ComplaintsGlassSkeleton() {
  const { t } = useTranslation();
  return (
    <View style={styles.skeleton} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <GlassSkeletonCard lines={1} />
      <FrostCard radius={22} style={styles.skeletonList}>
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </FrostCard>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 84 },
  pressed: { opacity: 0.75 },
  divider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  text: { flex: 1, minWidth: 0, gap: 4, alignItems: "flex-start" },
  title: { fontSize: 13.6, lineHeight: 17.6, alignSelf: "stretch" },
  subtitle: { fontSize: 11.6, lineHeight: 15.2, alignSelf: "stretch" },
  meta: { fontSize: 10.4, lineHeight: 14.4, alignSelf: "stretch", fontVariant: ["tabular-nums"] },
  skeleton: { gap: 16 },
  skeletonList: { overflow: "hidden" },
});
