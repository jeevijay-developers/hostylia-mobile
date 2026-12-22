/**
 * Student Profile hub: the identity hero and the Room / Bed tiles.
 *
 * - `ProfileHeroCard`: a frosted card with a glowing cyan rim and a light
 *   streak (SVG), the photo in a cyan ring, name, "Student ID: …", the KYC
 *   chip and "Property · City". Opens the Profile screen when permitted.
 * - `StayTiles`: "Room B-204" and "Bed 02" (or "Not allocated"), opening the
 *   room allocation sheet.
 * - `chipToneOf`: maps a status tone to a `GlassChip` tone.
 */
import { Bed, BedDouble } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

import {
  FrostCard,
  GlassChip,
  StorageAvatar,
  useGlassInk,
  useSvgId,
  type GlassChipTone,
  type GlyphComponent,
} from "@/design";
import { KYC_OVERALL_VISUAL } from "@/features/student/kyc/components";
import type { KycOverall } from "@/features/student/kyc/rules";
import type { StatusTone } from "@/theme/status";
import { useGlassUi } from "@/theme/use-theme-colors";

const HERO_RADIUS = 28;

export function chipToneOf(tone: StatusTone): GlassChipTone {
  return tone === "brand" ? "info" : tone;
}

/** The cyan light streak and corner glow across the hero (decorative). */
function HeroStreak() {
  const c = useGlassUi();
  const id = useSvgId("phero");
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <Svg width="100%" height="100%" viewBox="0 0 400 180" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${id}band`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.sheetStreak} stopOpacity={0} />
            <Stop offset="0.55" stopColor={c.sheetStreak} stopOpacity={0.12} />
            <Stop offset="1" stopColor={c.sheetStreak} stopOpacity={0.4} />
          </LinearGradient>
          <LinearGradient id={`${id}line`} x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={c.sheetStreak} stopOpacity={0} />
            <Stop offset="0.6" stopColor={c.sheetStreak} stopOpacity={0.6} />
            <Stop offset="1" stopColor={c.sheetStreak} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={`${id}edge`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0.15" stopColor={c.sheetStreak} stopOpacity={0} />
            <Stop offset="0.5" stopColor={c.sheetStreak} stopOpacity={0.9} />
            <Stop offset="0.85" stopColor={c.sheetStreak} stopOpacity={0} />
          </LinearGradient>
          <RadialGradient id={`${id}glow`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={c.sheetStreak} stopOpacity={0.55} />
            <Stop offset="1" stopColor={c.sheetStreak} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Path d="M150 180 C 230 150, 290 70, 360 22 C 375 12, 390 5, 400 2 L 400 48 C 350 70, 300 120, 230 180 Z" fill={`url(#${id}band)`} />
        <Path d="M170 180 C 240 145, 300 70, 360 24 C 375 13, 390 6, 400 3" stroke={`url(#${id}line)`} strokeWidth={1.6} fill="none" />
        <Path d="M60 179 L 340 179" stroke={`url(#${id}edge)`} strokeWidth={2} />
        <Ellipse cx="385" cy="6" rx="80" ry="40" fill={`url(#${id}glow)`} />
      </Svg>
    </View>
  );
}

export type ProfileHeroCardProps = {
  name: string;
  photoPath: string | null | undefined;
  /** Admission number. */
  studentId: string;
  /** KYC state for the chip; null while loading or after a failed read. */
  kyc: KycOverall | null;
  /** "Property · City", when known. */
  place: string | null;
  /** Opens the Profile screen (omit when the Profile module is off). */
  onPress?: () => void;
};

export function ProfileHeroCard({ name, photoPath, studentId, kyc, place, onPress }: ProfileHeroCardProps) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const idLine = t("profile.studentIdValue", { id: studentId });
  const kycLabel = kyc ? t(`studentKyc.overall.${kyc}`) : null;
  const details = [idLine, kycLabel, place].filter(Boolean).join(", ");
  return (
    <FrostCard
      radius={HERO_RADIUS}
      onPress={onPress}
      accessible
      accessibilityLabel={t("account.hub.heroA11y", { name, details })}
      accessibilityHint={onPress ? t("account.viewProfileHint") : undefined}
      style={[
        styles.hero,
        { borderColor: c.sheetRim, boxShadow: `0px 0px 22px ${c.sheetGlow}, 0px 12px 28px ${c.cardShadow}` },
      ]}
    >
      <HeroStreak />
      <View style={[styles.ring, { borderColor: c.accentInk, boxShadow: `0px 0px 16px ${c.sheetGlow}` }]}>
        <StorageAvatar path={photoPath} name={name} size="xl" isDecorative />
      </View>
      <View style={styles.identity}>
        <Text style={[styles.name, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
          {name}
        </Text>
        <Text style={[styles.idLine, ink.muted]} numberOfLines={1} selectable maxFontSizeMultiplier={1.3}>
          {idLine}
        </Text>
        {kyc && kycLabel ? (
          <View style={styles.chip}>
            <GlassChip
              tone={chipToneOf(KYC_OVERALL_VISUAL[kyc].tone)}
              icon={KYC_OVERALL_VISUAL[kyc].icon}
              label={kycLabel}
            />
          </View>
        ) : null}
        {place ? (
          <Text style={[styles.place, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {place}
          </Text>
        ) : null}
      </View>
    </FrostCard>
  );
}

// ─── Room / Bed tiles ───────────────────────────────────────────────────────

function StayTile({
  icon: Icon,
  label,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  icon: GlyphComponent;
  label: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <FrostCard
      radius={20}
      onPress={onPress}
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      style={styles.tile}
    >
      <Icon size={30} color={c.accentInk} strokeWidth={1.7} />
      <View style={[styles.tileDivider, { backgroundColor: c.divider }]} />
      <Text style={[styles.tileText, ink.title]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </FrostCard>
  );
}

export function StayTiles({
  roomNumber,
  bedCode,
  onPress,
}: {
  roomNumber: string | null;
  /** Null without an open allocation. */
  bedCode: string | null;
  /** Opens the room allocation sheet. */
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const hint = onPress ? t("studentHome.room.hint") : undefined;
  if (!bedCode) {
    return (
      <View style={styles.tiles}>
        <StayTile icon={BedDouble} label={t("studentHome.room.none")} onPress={onPress} accessibilityHint={hint} />
      </View>
    );
  }
  return (
    <View style={styles.tiles}>
      {roomNumber ? (
        <StayTile
          icon={BedDouble}
          label={t("studentHome.room.room", { room: roomNumber })}
          onPress={onPress}
          accessibilityHint={hint}
        />
      ) : null}
      <StayTile icon={Bed} label={t("studentHome.room.bed", { bed: bedCode })} onPress={onPress} accessibilityHint={hint} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { borderRadius: HERO_RADIUS, overflow: "hidden" },
  hero: { flexDirection: "row", alignItems: "center", gap: 18, paddingVertical: 22, paddingHorizontal: 18, minHeight: 150 },
  ring: { borderRadius: 999, borderWidth: 3, padding: 3 },
  identity: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontSize: 20.8, lineHeight: 24.8, letterSpacing: -0.3 },
  idLine: { fontSize: 12.8, lineHeight: 16.8, fontWeight: "600" },
  chip: { flexDirection: "row", marginVertical: 3 },
  place: { fontSize: 12.8, lineHeight: 16.8 },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, minHeight: 64 },
  tileDivider: { width: 1, alignSelf: "stretch", marginVertical: 2 },
  tileText: { flex: 1, fontSize: 15.2, lineHeight: 19.2 },
});
