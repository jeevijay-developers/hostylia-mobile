/**
 * Glass gate-pass cards for the student Gate Pass tab and detail:
 * - `PassSummaryRow`: status well | divider | number, status chip, reason,
 *   dates | chevron. The current pass header and each "My requests" row.
 * - `PassTimes`: leave / back-by tiles, tabular figures.
 * - `CurrentPassCard`: the pass that matters now, with times, alerts and
 *   (when the student can write and the pass is APPROVED / ACTIVE) the QR.
 * - `PassHistoryList`: the filtered requests in one frosted list.
 * - `GatePassSkeleton`: first-load placeholder.
 */
import { IdCard } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  FrostCard,
  GlassChevron,
  GlassIconWell,
  GlassList,
  GlassSkeletonCard,
  haptics,
  PAGE_PADDING,
  SkeletonListRow,
  useGlassInk,
  useGlassToneGlyph,
} from "@/design";
import type { Formatters } from "@/lib/format";
import { useGlassUi } from "@/theme/use-theme-colors";

import { isScannablePass, passVisual, type StudentPass } from "./model";
import { PassQrCard } from "./qr-card";
import { PassAlerts, PassStatusChip } from "./status";

const CARD_PADDING = 14;

/** "Reason · Destination" (or the reason alone). */
function passPurpose(pass: StudentPass): string {
  const destination = pass.destination?.trim();
  return destination ? `${pass.reason} · ${destination}` : pass.reason;
}

function PassSummaryRow({
  pass,
  fmt,
  onPress,
  showDates = false,
  accessibilityLabel,
}: {
  pass: StudentPass;
  fmt: Formatters;
  onPress: () => void;
  /** Add the "out – back" line (history rows; the current card shows `PassTimes`). */
  showDates?: boolean;
  accessibilityLabel?: string;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const visual = passVisual(pass);
  const glyph = useGlassToneGlyph(visual.tone);
  const number = pass.pass_number || t("gatePass.passFallback");
  const dates = `${fmt.dateTime(pass.out_at)} – ${fmt.dateTime(pass.expected_in_at)}`;
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? [number, t(visual.labelKey), passPurpose(pass), showDates ? dates : null].filter(Boolean).join(", ")
      }
      accessibilityHint={t("gatePass.openDetailHint")}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <GlassIconWell icon={IdCard} color={glyph.color} fill={glyph.fill} size={56} iconSize={30} />
      <View style={[styles.vDivider, { backgroundColor: c.divider }]} />
      <View style={styles.text}>
        <Text style={[styles.title, ink.title]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {number}
        </Text>
        <PassStatusChip pass={pass} size="sm" />
        <Text style={[styles.subtitle, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {passPurpose(pass)}
        </Text>
        {showDates ? (
          <Text style={[styles.meta, { color: c.inkTertiary }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {dates}
          </Text>
        ) : null}
      </View>
      <GlassChevron />
    </Pressable>
  );
}

function TimeTile({ label, value }: { label: string; value: string }) {
  const c = useGlassUi();
  return (
    <View style={[styles.tile, { backgroundColor: c.fieldFill, borderColor: c.fieldRim }]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.tileLabel, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
      <Text style={[styles.tileValue, { color: c.ink }]} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
    </View>
  );
}

/** Leave (or left) and back-by (or returned) times, on the property's clock. */
function PassTimes({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  const leftAt = pass.actual_out_at ?? null;
  const backAt = pass.actual_in_at ?? null;
  return (
    <View style={styles.times}>
      <TimeTile label={leftAt ? t("gatePass.leftAt") : t("gatePass.leave")} value={fmt.dateTime(leftAt ?? pass.out_at)} />
      <TimeTile
        label={backAt ? t("gatePass.returnedAt") : t("gatePass.backBy")}
        value={fmt.dateTime(backAt ?? pass.expected_in_at)}
      />
    </View>
  );
}

export function CurrentPassCard({
  pass,
  studentId,
  canWrite,
  fmt,
  onOpen,
}: {
  pass: StudentPass;
  studentId: string;
  canWrite: boolean;
  fmt: Formatters;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <FrostCard radius={22}>
      <PassSummaryRow
        pass={pass}
        fmt={fmt}
        onPress={onOpen}
        accessibilityLabel={`${t("gatePass.currentPass")}, ${pass.pass_number || t("gatePass.passFallback")}, ${t(passVisual(pass).labelKey)}`}
      />
      <View style={styles.cardBody}>
        <PassTimes pass={pass} fmt={fmt} />
        <PassAlerts pass={pass} fmt={fmt} />
        {canWrite && isScannablePass(pass.status) ? (
          <PassQrCard pass={pass} studentId={studentId} fmt={fmt} inset={PAGE_PADDING + CARD_PADDING} />
        ) : null}
      </View>
    </FrostCard>
  );
}

export function PassHistoryList({
  passes,
  fmt,
  onOpen,
}: {
  passes: readonly StudentPass[];
  fmt: Formatters;
  onOpen: (id: string) => void;
}) {
  return (
    <GlassList>
      {passes.map((pass) => (
        <PassSummaryRow key={pass.id} pass={pass} fmt={fmt} showDates onPress={() => onOpen(pass.id)} />
      ))}
    </GlassList>
  );
}

export function GatePassSkeleton() {
  const { t } = useTranslation();
  return (
    <View style={styles.skeleton} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <GlassSkeletonCard lines={5} minHeight={224} />
      <FrostCard radius={22} style={styles.skeletonList}>
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </FrostCard>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: CARD_PADDING, minHeight: 84 },
  pressed: { opacity: 0.75 },
  vDivider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  text: { flex: 1, minWidth: 0, gap: 4, alignItems: "flex-start" },
  title: { fontSize: 13.6, lineHeight: 17.6, fontVariant: ["tabular-nums"] },
  subtitle: { fontSize: 11.6, lineHeight: 15.2, alignSelf: "stretch" },
  meta: { fontSize: 10.4, lineHeight: 14.4, alignSelf: "stretch", fontVariant: ["tabular-nums"] },
  cardBody: { gap: 14, paddingHorizontal: CARD_PADDING, paddingBottom: CARD_PADDING },
  times: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, minWidth: 0, gap: 2, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderCurve: "continuous" },
  tileLabel: { fontSize: 9.6, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase" },
  tileValue: { fontSize: 12, lineHeight: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  skeleton: { gap: 16 },
  skeletonList: { overflow: "hidden" },
});
