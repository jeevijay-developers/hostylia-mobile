/**
 * Liquid Glass form controls:
 * - `GlassSwitchRow`: glyph, title, subtitle and a token-coloured switch
 *   ("Submit anonymously").
 * - `StarRating`: 1–5 stars (gold with a soft glow when filled, outline
 *   when empty), 44pt targets, one adjustable control for screen readers,
 *   an optional caption under the stars ("Good"). Read-only without `onChange`.
 * - `DashedAddTile`: the dashed "Add photo" tile (camera-plus glyph + label).
 * - `GlassCheckbox`: a rounded-square checkbox (44pt target) for consent rows.
 */
import { Camera, Check, Plus, Star } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Switch, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";

import { haptics } from "@/design/haptics";
import { useSvgId } from "@/design/LiquidGlass";
import { GlassIconWell } from "@/design/glass/GlassRows";
import { useGlassInk, type GlyphComponent } from "@/design/glass/shared";
import { useGlassUi } from "@/theme/use-theme-colors";

// ─── Switch row ─────────────────────────────────────────────────────────────

export type GlassSwitchRowProps = {
  title: string;
  subtitle?: string;
  /** Leading accent glyph. */
  icon?: GlyphComponent;
  /** Put the glyph in a well + divider, like `GlassListItem` rows (inside a `GlassList`). */
  hasWell?: boolean;
  value: boolean;
  onValueChange: (next: boolean) => void;
  isDisabled?: boolean;
  /** Selection haptic on toggle (default). Turn off when `onValueChange` confirms with its own. */
  hasHaptic?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function GlassSwitchRow({
  title,
  subtitle,
  icon: Icon,
  hasWell = false,
  value,
  onValueChange,
  isDisabled = false,
  hasHaptic = true,
  style,
}: GlassSwitchRowProps) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <View style={[styles.switchRow, style]}>
      {Icon && hasWell ? (
        <>
          <GlassIconWell icon={Icon} iconSize={26} />
          <View style={[styles.wellDivider, { backgroundColor: c.divider }]} />
        </>
      ) : Icon ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon size={30} color={c.accentInk} strokeWidth={1.7} />
        </View>
      ) : null}
      <View style={styles.flex} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[styles.switchTitle, ink.title]} maxFontSizeMultiplier={1.4}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.switchSubtitle, ink.muted]} maxFontSizeMultiplier={1.4}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={(next) => {
          if (hasHaptic) haptics.selection();
          onValueChange(next);
        }}
        disabled={isDisabled}
        trackColor={{ true: c.switchTrackOn, false: c.switchTrackOff }}
        thumbColor={c.switchThumb}
        ios_backgroundColor={c.switchTrackOff}
        accessibilityLabel={title}
        accessibilityHint={subtitle}
      />
    </View>
  );
}

// ─── Star rating ────────────────────────────────────────────────────────────

const STAR_TARGET = 52;

function RatingStar({ isFilled, size }: { isFilled: boolean; size: number }) {
  const c = useGlassUi();
  const id = useSvgId("star");
  return (
    <View style={[styles.star, { width: STAR_TARGET, height: STAR_TARGET }]}>
      {isFilled ? (
        <Svg pointerEvents="none" width={STAR_TARGET} height={STAR_TARGET} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={c.starGlow} stopOpacity={1} />
              <Stop offset="1" stopColor={c.starGlow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={STAR_TARGET / 2} cy={STAR_TARGET / 2} r={STAR_TARGET / 2} fill={`url(#${id})`} />
        </Svg>
      ) : null}
      <Star
        size={size}
        color={isFilled ? c.starFill : c.starOutline}
        fill={isFilled ? c.starFill : "transparent"}
        strokeWidth={isFilled ? 1.4 : 1.6}
        strokeLinejoin="round"
      />
    </View>
  );
}

export type StarRatingProps = {
  /** Current rating, 0 (none) … `max`. */
  value: number;
  /** Omit for a read-only rating. */
  onChange?: (next: number) => void;
  /** Spoken name of the control ("Rating for breakfast"). */
  label: string;
  /** Text under the stars ("Good"); also the spoken value when set. */
  caption?: string;
  max?: number;
  /** Star glyph size. Default 40. */
  size?: number;
  isDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function StarRating({ value, onChange, label, caption, max = 5, size = 40, isDisabled = false, style }: StarRatingProps) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const isReadOnly = !onChange || isDisabled;
  const set = (next: number) => {
    const clamped = Math.max(1, Math.min(max, next));
    if (isReadOnly || clamped === value) return;
    haptics.selection();
    onChange?.(clamped);
  };
  const spokenValue = value > 0 ? t("design.glass.starValue", { rating: value, max }) : t("design.glass.starNone");
  return (
    <View style={[styles.rating, style]}>
      <View
        accessible
        accessibilityRole={isReadOnly ? "text" : "adjustable"}
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max, now: value, text: caption ? `${spokenValue}, ${caption}` : spokenValue }}
        accessibilityState={{ disabled: isDisabled }}
        accessibilityActions={isReadOnly ? undefined : [{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === "increment" ? 1 : -1))}
        style={styles.stars}
      >
        {Array.from({ length: max }, (_, i) => {
          const n = i + 1;
          return (
            <Pressable
              key={n}
              onPress={() => set(n)}
              disabled={isReadOnly}
              importantForAccessibility="no"
              accessibilityElementsHidden
              style={({ pressed }) => pressed && styles.pressed}
            >
              <RatingStar isFilled={n <= value} size={size} />
            </Pressable>
          );
        })}
      </View>
      {caption ? (
        <Text style={[styles.caption, { color: c.inkSecondary }]} importantForAccessibility="no" accessibilityElementsHidden maxFontSizeMultiplier={1.4}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

// ─── Dashed add tile ────────────────────────────────────────────────────────

export type DashedAddTileProps = {
  onPress: () => void;
  /** Default "Add photo". */
  label?: string;
  accessibilityHint?: string;
  isDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Dashed "Add photo" tile with a camera-plus glyph. */
export function DashedAddTile({ onPress, label, accessibilityHint, isDisabled = false, style }: DashedAddTileProps) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const text = label ?? t("design.glass.addPhoto");
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [
        styles.tile,
        { borderColor: c.dashedRim, backgroundColor: c.fieldFill },
        (pressed || isDisabled) && styles.dim,
        style,
      ]}
    >
      <View>
        <Camera size={34} color={c.accentInk} strokeWidth={1.7} />
        <View style={styles.plus}>
          <Plus size={16} color={c.accentInk} strokeWidth={2.4} />
        </View>
      </View>
      <Text style={[styles.tileLabel, { color: c.ink }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {text}
      </Text>
    </Pressable>
  );
}

// ─── Checkbox ───────────────────────────────────────────────────────────────

export type GlassCheckboxProps = {
  value: boolean;
  onValueChange: (next: boolean) => void;
  /** What ticking it means (announced with the checked state). */
  accessibilityLabel: string;
  isDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function GlassCheckbox({ value, onValueChange, accessibilityLabel, isDisabled = false, style }: GlassCheckboxProps) {
  const c = useGlassUi();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value, disabled: isDisabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={isDisabled}
      onPress={() => {
        haptics.selection();
        onValueChange(!value);
      }}
      style={[styles.checkboxTarget, isDisabled && styles.disabled, style]}
    >
      <View
        style={[
          styles.checkbox,
          value
            ? { backgroundColor: c.checkboxOn, borderColor: c.checkboxOn }
            : { backgroundColor: c.fieldFill, borderColor: c.fieldRim },
        ]}
      >
        {value ? <Check size={16} color={c.checkboxCheck} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  checkboxTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.5 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 },
  wellDivider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  switchTitle: { fontSize: 14.4, lineHeight: 18.4 },
  switchSubtitle: { fontSize: 11.6, lineHeight: 15.2, marginTop: 2 },

  rating: { alignItems: "center", gap: 4 },
  stars: { flexDirection: "row", justifyContent: "center", gap: 6 },
  star: { alignItems: "center", justifyContent: "center" },
  caption: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "600" },
  pressed: { transform: [{ scale: 0.92 }] },

  tile: {
    width: 128,
    minHeight: 104,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 10,
  },
  plus: { position: "absolute", top: -8, right: -10 },
  tileLabel: { fontSize: 12, fontWeight: "600", textAlign: "center" },
  dim: { opacity: 0.6 },
});
