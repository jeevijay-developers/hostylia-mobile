/**
 * Liquid Glass rows and small content pieces (frosted, no live blur):
 * - `GlassIconWell`: rounded-square tinted well with a glyph (decorative).
 * - `GlassChevron`: the trailing "›".
 * - `GlassSectionTitle`: section heading on the ground ("Account", "Notices").
 * - `GlassCardTitle`: heading (+ optional hint) inside a frosted card.
 * - `GlassRowCard`: one frosted card "well | divider | title/subtitle | trailing".
 * - `GlassList` + `GlassListItem`: the same rows grouped in ONE card with
 *   hairline separators (Profile "Account", "Preferences").
 * - `RowPillButton`: the "Request" capsule used as a row's trailing action.
 * - `GlassDetailRow`: "icon | divider | label ....... value" (room allocation).
 * - `GlassMediaCard`: icon well OR photo | divider | title / subtitle / extra.
 * - `GlassSummaryRow` + `GlassDivider`: "Invoice amount ..... ₹6,500" lines.
 * - `GlassChip`: status capsule (success / info / neutral / warning / danger).
 * - `GlassNote`: small icon + muted helper text ("Your request will be sent…").
 */
import { Image, type ImageSource } from "expo-image";
import { Check, ChevronRight } from "lucide-react-native";
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { haptics } from "@/design/haptics";
import { FrostCard, FrostPill } from "@/design/LiquidGlass";
import { useGlassInk, type GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

// ─── Atoms ──────────────────────────────────────────────────────────────────

export type GlassIconWellProps = {
  icon: GlyphComponent;
  /** Glyph colour (a `useGlassUi()` token). Default `accentInk`. */
  color?: string;
  /** Well fill. Default `wellBlue`. */
  fill?: string;
  /** Side in dp. Default 44. */
  size?: number;
  /** Glyph size. Default 52% of the side. */
  iconSize?: number;
};

/** Rounded-square tinted well with a glyph. Decorative (hidden from screen readers). */
export function GlassIconWell({ icon: Icon, color, fill, size = 44, iconSize }: GlassIconWellProps) {
  const c = useGlassUi();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.well,
        { width: size, height: size, borderRadius: size * 0.3, backgroundColor: fill ?? c.wellBlue, borderColor: c.cardRim },
      ]}
    >
      <Icon size={iconSize ?? size * 0.52} color={color ?? c.accentInk} strokeWidth={1.9} />
    </View>
  );
}

/** Trailing "›" of a pressable row. */
export function GlassChevron({ size = 20 }: { size?: number }) {
  const c = useGlassUi();
  return <ChevronRight size={size} color={c.ink} strokeWidth={2} />;
}

/** Trailing check of the chosen row in a pick list. */
function GlassCheck() {
  const c = useGlassUi();
  return <Check size={22} color={c.accentInk} strokeWidth={2.4} />;
}

/** Section heading on the ground ("Quick actions", "Account", "Notices"). */
export function GlassSectionTitle({ children }: { children: string }) {
  const ink = useGlassInk();
  return (
    <Text accessibilityRole="header" style={[styles.section, ink.title]} maxFontSizeMultiplier={1.4}>
      {children}
    </Text>
  );
}

/** Heading (+ optional hint) at the top of a frosted card ("Request timeline"). */
export function GlassCardTitle({ title, hint }: { title: string; hint?: string }) {
  const ink = useGlassInk();
  return (
    <View style={styles.cardTitleBlock}>
      <Text accessibilityRole="header" style={[styles.cardTitle, ink.title]} maxFontSizeMultiplier={1.4}>
        {title}
      </Text>
      {hint ? (
        <Text style={[styles.cardHint, ink.muted]} maxFontSizeMultiplier={1.4}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Horizontal hairline (between summary rows, inside sheets). */
export function GlassDivider({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useGlassUi();
  return <View style={[styles.hDivider, { backgroundColor: c.divider }, style]} />;
}

// ─── Row content shared by card rows and grouped rows ───────────────────────

type RowContentProps = {
  icon: GlyphComponent;
  /** Glyph colour. Default `accentInk`. */
  iconColor?: string;
  title: string;
  subtitle?: string | null;
  /** Unread marker before the title. */
  leadingDot?: boolean;
};

function RowContent({ icon, iconColor, title, subtitle, leadingDot }: RowContentProps) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <>
      <GlassIconWell icon={icon} color={iconColor} iconSize={26} />
      <View style={[styles.vDivider, { backgroundColor: c.divider }]} />
      <View style={styles.flex}>
        <View style={styles.rowTitleLine}>
          {leadingDot ? <View style={[styles.unreadDot, { backgroundColor: c.alertDot }]} /> : null}
          <Text style={[styles.rowTitle, ink.title]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );
}

export type GlassRowCardProps = RowContentProps & {
  /** Replaces the default chevron (e.g. `RowPillButton`, a chip, an amount). */
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/** One frosted row card: well | divider | title/subtitle | trailing (chevron when pressable). */
export function GlassRowCard({
  trailing,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  ...content
}: GlassRowCardProps) {
  return (
    <FrostCard
      radius={20}
      style={styles.rowCard}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
    >
      <RowContent {...content} />
      {trailing ?? (onPress ? <GlassChevron /> : null)}
    </FrostCard>
  );
}

/** Rows grouped in one frosted card, separated by hairlines. Children: `GlassListItem`s. */
export function GlassList({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useGlassUi();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <FrostCard radius={22} style={[styles.list, style]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {i > 0 ? <View style={[styles.listSeparator, { backgroundColor: c.divider }]} /> : null}
          {child}
        </Fragment>
      ))}
    </FrostCard>
  );
}

export type GlassListItemProps = GlassRowCardProps & {
  /**
   * Pick-list row (theme, workspace): when set, the row is spoken as
   * selected / not selected and its default trailing is a check on the
   * chosen row instead of a chevron.
   */
  isSelected?: boolean;
  /** Not pressable right now (dimmed). */
  isDisabled?: boolean;
};

/** A row inside `GlassList`. Pressable when `onPress` is set (chevron by default). */
export function GlassListItem({
  trailing,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  isSelected,
  isDisabled = false,
  ...content
}: GlassListItemProps) {
  const pickMark = isSelected ? <GlassCheck /> : null;
  const end = trailing ?? (isSelected !== undefined ? pickMark : onPress ? <GlassChevron /> : null);
  if (!onPress) {
    return (
      <View style={styles.listItem} accessible accessibilityLabel={accessibilityLabel}>
        <RowContent {...content} />
        {end}
      </View>
    );
  }
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [content.title, content.subtitle].filter(Boolean).join(", ")}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: isSelected, disabled: isDisabled }}
      style={({ pressed }) => [styles.listItem, pressed && styles.pressedRow, isDisabled && !isSelected && styles.disabledRow]}
    >
      <RowContent {...content} />
      {end}
    </Pressable>
  );
}

/** "Request" capsule used as a row card's trailing action. */
export function RowPillButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useGlassUi();
  return (
    <FrostPill onPress={onPress} accessibilityLabel={label} style={styles.rowPill}>
      <Text style={[styles.pillTextLarge, { color: c.pillInk }]} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </FrostPill>
  );
}

// ─── Detail / media / summary ───────────────────────────────────────────────

/** Frosted "icon | divider | label ....... value" row (room allocation details). */
export function GlassDetailRow({ icon: Icon, label, value }: { icon: GlyphComponent; label: string; value: string }) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <FrostCard radius={16} style={styles.detailRow} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon size={24} color={c.accentInk} strokeWidth={1.8} />
      <View style={[styles.vDivider, { backgroundColor: c.divider }]} />
      <Text style={[styles.detailLabel, { color: c.inkTertiary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
      <Text style={[styles.detailValue, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
    </FrostCard>
  );
}

export type GlassMediaCardProps = {
  title: string;
  subtitle?: string | null;
  /** Leading glyph in a large well (ignored when `image` is set). */
  icon?: GlyphComponent;
  /** Leading photo thumbnail (require() or { uri }). */
  image?: ImageSource | number | null;
  /** Under the subtitle (e.g. a `GlassChip`). */
  extra?: ReactNode;
  /** Optional trailing node (amount, chip). */
  trailing?: ReactNode;
  accessibilityLabel?: string;
};

/** Summary card: icon well or photo | divider | title / subtitle / extra (review payment, rate meal). */
export function GlassMediaCard({ title, subtitle, icon, image, extra, trailing, accessibilityLabel }: GlassMediaCardProps) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <FrostCard
      radius={22}
      style={styles.media}
      accessible
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(", ")}
    >
      {image ? (
        <Image source={image} style={styles.mediaImage} contentFit="cover" accessible={false} />
      ) : icon ? (
        <GlassIconWell icon={icon} size={64} iconSize={34} />
      ) : null}
      {image || icon ? <View style={[styles.vDivider, { backgroundColor: c.divider }]} /> : null}
      <View style={[styles.flex, styles.mediaText]}>
        <Text style={[styles.mediaTitle, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.mediaSubtitle, ink.muted]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {subtitle}
          </Text>
        ) : null}
        {extra ? <View style={styles.mediaExtra}>{extra}</View> : null}
      </View>
      {trailing}
    </FrostCard>
  );
}

/** "Label ....... value" line; `isEmphasized` for the total ("Amount to pay"). */
export function GlassSummaryRow({
  label,
  value,
  isEmphasized = false,
}: {
  label: string;
  value: string;
  isEmphasized?: boolean;
}) {
  const ink = useGlassInk();
  return (
    <View style={styles.summaryRow} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text
        style={[isEmphasized ? styles.summaryLabelStrong : styles.summaryLabel, isEmphasized ? ink.title : ink.body]}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
      <Text
        style={[isEmphasized ? styles.summaryValueStrong : styles.summaryValue, ink.title]}
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.2}
      >
        {value}
      </Text>
    </View>
  );
}

// ─── Chip + note ────────────────────────────────────────────────────────────

export type GlassChipTone = "success" | "info" | "neutral" | "warning" | "danger";

/** Non-interactive status capsule: "Verified", "Allocated", "Dark", "Due 22 Dec 2026". */
export function GlassChip({
  label,
  tone = "neutral",
  icon: Icon,
  size = "md",
}: {
  label: string;
  tone?: GlassChipTone;
  /** Optional leading glyph (e.g. `CircleCheck` for Verified). */
  icon?: GlyphComponent;
  size?: "sm" | "md";
}) {
  const c = useGlassUi();
  const colors = {
    success: { bg: c.chipSuccessFill, fg: c.chipSuccessInk, rim: c.chipSuccessFill },
    info: { bg: c.chipInfoFill, fg: c.chipInfoInk, rim: c.chipInfoFill },
    neutral: { bg: c.chipNeutralFill, fg: c.chipNeutralInk, rim: c.chipNeutralRim },
    warning: { bg: c.heroChipFill, fg: c.heroChipInk, rim: c.heroChipFill },
    danger: { bg: c.heroDangerChipFill, fg: c.heroDangerChipInk, rim: c.heroDangerChipFill },
  }[tone];
  const isSmall = size === "sm";
  return (
    <View
      style={[
        styles.chip,
        isSmall ? styles.chipSm : styles.chipMd,
        { backgroundColor: colors.bg, borderColor: colors.rim },
      ]}
    >
      {Icon ? <Icon size={isSmall ? 14 : 18} color={colors.fg} strokeWidth={2.2} /> : null}
      <Text
        style={[isSmall ? styles.chipTextSm : styles.chipTextMd, { color: colors.fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </View>
  );
}

/** Small helper line: glyph (bare, or in a small well with `isFramed`) + muted text. */
export function GlassNote({
  icon: Icon,
  children,
  isFramed = false,
}: {
  icon: GlyphComponent;
  children: string;
  isFramed?: boolean;
}) {
  const c = useGlassUi();
  return (
    <View style={styles.note}>
      {isFramed ? (
        <GlassIconWell icon={Icon} size={36} iconSize={20} />
      ) : (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon size={24} color={c.accentInk} strokeWidth={1.8} />
        </View>
      )}
      <Text style={[styles.noteText, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  section: { fontSize: 17.6, lineHeight: 22.4, letterSpacing: -0.2, marginTop: 6 },
  cardTitleBlock: { gap: 2 },
  cardTitle: { fontSize: 14.4, lineHeight: 19.2 },
  cardHint: { fontSize: 11.6, lineHeight: 15.2 },
  well: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderCurve: "continuous" },
  vDivider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  hDivider: { height: StyleSheet.hairlineWidth * 2, alignSelf: "stretch" },

  rowCard: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, minHeight: 66 },
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowTitle: { fontSize: 13.6, lineHeight: 17.6, flexShrink: 1 },
  rowSubtitle: { fontSize: 11.6, lineHeight: 15.2, marginTop: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },

  list: { overflow: "hidden" },
  listItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, minHeight: 68 },
  listSeparator: { height: StyleSheet.hairlineWidth * 2, opacity: 0.8 },
  pressedRow: { opacity: 0.7 },
  disabledRow: { opacity: 0.55 },

  rowPill: { alignSelf: "center", minHeight: 38, paddingHorizontal: 20 },
  pillTextLarge: { fontSize: 12.8, fontWeight: "700" },

  detailRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, paddingLeft: 16, paddingRight: 18, minHeight: 54 },
  detailLabel: { fontSize: 13.2, lineHeight: 17.6, flexShrink: 0 },
  detailValue: { flex: 1, fontSize: 13.6, lineHeight: 17.6, textAlign: "right" },

  media: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, minHeight: 96 },
  mediaImage: { width: 118, height: 82, borderRadius: 14 },
  mediaText: { gap: 3 },
  mediaTitle: { fontSize: 15.2, lineHeight: 20 },
  mediaSubtitle: { fontSize: 12, lineHeight: 16 },
  mediaExtra: { marginTop: 6, flexDirection: "row" },

  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 32 },
  summaryLabel: { fontSize: 13.2, lineHeight: 17.6, flexShrink: 1 },
  summaryLabelStrong: { fontSize: 16, lineHeight: 20.8, flexShrink: 1 },
  summaryValue: { fontSize: 14.4, lineHeight: 19.2, fontVariant: ["tabular-nums"] },
  summaryValueStrong: { fontSize: 22.4, lineHeight: 27.2, fontWeight: "800", fontVariant: ["tabular-nums"] },

  chip: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderRadius: 999, borderWidth: 1 },
  chipSm: { paddingHorizontal: 10, paddingVertical: 2 },
  chipMd: { paddingHorizontal: 14, paddingVertical: 4, minHeight: 32 },
  chipTextSm: { fontSize: 10.4, fontWeight: "700" },
  chipTextMd: { fontSize: 12.4, fontWeight: "700" },

  note: { flexDirection: "row", alignItems: "center", gap: 12 },
  noteText: { flex: 1, fontSize: 12.4, lineHeight: 16.8 },
});
