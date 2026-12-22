/**
 * Glass controls of the student Complaints tab:
 * - `ComplaintActions`: "New complaint" glow button (when the student may
 *   raise) + the frosted "Categories & help" capsule.
 * - `ComplaintCountTiles`: Open / In progress / Resolved counts that double
 *   as status filters (the active one gets the focus rim).
 * - `ComplaintSearchRow`: glass search field (clear button) + "Filters (n)".
 */
import { CircleCheck, CircleDot, Clock, LifeBuoy, ListFilter, Plus, Search, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  FrostCard,
  FrostPill,
  GlassFieldIconButton,
  GlassIconWell,
  GlassTextField,
  GlowButton,
  useGlassInk,
  useGlassToneGlyph,
  type GlyphComponent,
} from "@/design";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { useGlassUi } from "@/theme/use-theme-colors";

import type { ComplaintFilter } from "../model";

// ─── Actions ────────────────────────────────────────────────────────────────

export function ComplaintActions({
  canRaise,
  onNew,
  onHelp,
}: {
  canRaise: boolean;
  onNew: () => void;
  onHelp: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={styles.actions}>
      {canRaise ? (
        <GlowButton label={t("complaints.newCta")} icon={Plus} size="md" haptic="impact" onPress={onNew} style={styles.flex} />
      ) : null}
      <FrostPill
        onPress={onHelp}
        accessibilityLabel={t("complaints.helpCta")}
        style={[styles.helpPill, canRaise ? null : styles.flex]}
      >
        <LifeBuoy size={18} color={c.pillInk} strokeWidth={2.2} />
        <Text style={[styles.pillText, { color: c.pillInk }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {t("complaints.helpCta")}
        </Text>
      </FrostPill>
    </View>
  );
}

// ─── Count tiles ────────────────────────────────────────────────────────────

type CountFilter = Exclude<ComplaintFilter, "all" | "cancelled">;

function CountTile({
  icon,
  tone,
  label,
  value,
  isActive,
  onPress,
}: {
  icon: GlyphComponent;
  tone: StatusTone;
  label: string;
  value: string;
  isActive: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const glyph = useGlassToneGlyph(tone);
  return (
    <FrostCard
      radius={20}
      onPress={onPress}
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={t("complaints.list.countHint")}
      accessibilityState={{ selected: isActive }}
      style={[styles.tile, isActive && { borderColor: c.fieldRimFocus, boxShadow: `0px 0px 12px ${c.buttonAquaGlow}` }]}
    >
      <GlassIconWell icon={icon} color={glyph.color} fill={glyph.fill} size={34} iconSize={19} />
      <Text style={[styles.tileValue, ink.title]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
      <Text style={[styles.tileLabel, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </FrostCard>
  );
}

export function ComplaintCountTiles({
  counts,
  filter,
  fmt,
  onPick,
}: {
  counts: Record<CountFilter, number>;
  filter: ComplaintFilter;
  fmt: Formatters;
  onPick: (next: CountFilter) => void;
}) {
  const { t } = useTranslation();
  const tiles: ReadonlyArray<{ key: CountFilter; icon: GlyphComponent; tone: StatusTone; label: string }> = [
    { key: "open", icon: CircleDot, tone: "info", label: t("complaints.list.open") },
    { key: "in_progress", icon: Clock, tone: "warning", label: t("complaints.list.inProgress") },
    { key: "resolved", icon: CircleCheck, tone: "success", label: t("complaints.list.resolved") },
  ];
  return (
    <View style={styles.tiles}>
      {tiles.map((tile) => (
        <CountTile
          key={tile.key}
          icon={tile.icon}
          tone={tile.tone}
          label={tile.label}
          value={fmt.count(counts[tile.key])}
          isActive={filter === tile.key}
          onPress={() => onPick(tile.key)}
        />
      ))}
    </View>
  );
}

// ─── Search + filters ───────────────────────────────────────────────────────

export function ComplaintSearchRow({
  search,
  onSearch,
  filterCount,
  onOpenFilters,
}: {
  search: string;
  onSearch: (next: string) => void;
  /** Active sheet filters (priority, category, sort). */
  filterCount: number;
  onOpenFilters: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const filterLabel = filterCount > 0 ? t("complaints.filters.openCount", { count: filterCount }) : t("complaints.filters.open");
  return (
    <View style={styles.searchRow}>
      <GlassTextField
        label={t("complaints.list.searchLabel")}
        isLabelHidden
        placeholder={t("complaints.list.searchPlaceholder")}
        value={search}
        onChangeText={onSearch}
        returnKeyType="search"
        autoCorrect={false}
        leading={<Search size={20} color={c.inkSecondary} strokeWidth={2} />}
        trailing={search ? <GlassFieldIconButton icon={X} accessibilityLabel={t("common.clear")} onPress={() => onSearch("")} /> : undefined}
        style={styles.flex}
      />
      <FrostPill
        onPress={onOpenFilters}
        accessibilityLabel={filterLabel}
        style={[styles.filterPill, filterCount > 0 && { backgroundColor: c.chipInfoFill, borderColor: c.fieldRimFocus }]}
      >
        <ListFilter size={18} color={filterCount > 0 ? c.chipInfoInk : c.pillInk} strokeWidth={2.2} />
        <Text
          style={[styles.pillText, { color: filterCount > 0 ? c.chipInfoInk : c.pillInk }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {filterLabel}
        </Text>
      </FrostPill>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  helpPill: { alignSelf: "center", justifyContent: "center", minHeight: 48, paddingHorizontal: 18, gap: 8 },
  pillText: { fontSize: 12.8, fontWeight: "700", flexShrink: 1 },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, minWidth: 0, gap: 6, padding: 12, minHeight: 104 },
  tileValue: { fontSize: 19.2, lineHeight: 24, fontVariant: ["tabular-nums"] },
  tileLabel: { fontSize: 10.8, lineHeight: 14.4 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  filterPill: { minHeight: 56, paddingHorizontal: 16, gap: 8 },
});
