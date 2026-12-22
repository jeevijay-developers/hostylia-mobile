/**
 * The rotating gate-pass QR on glass (web GatePassQrCard): the code on its
 * own white tile (scanner contrast in both themes) with skeleton, error +
 * retry and "new code" states, plus the manual verification panel (web
 * GatePassManualCode). Mount only when the student can write: issuing a
 * code is an update.
 */
import * as Clipboard from "expo-clipboard";
import { Copy, KeyRound, QrCode as QrIcon, RefreshCw, RotateCcw, TriangleAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { QrCode } from "@/components/QrCode";
import {
  FrostPill,
  GlassFieldIconButton,
  Skeleton,
  useGlassInk,
  useNotify,
  type GlyphComponent,
} from "@/design";
import type { Formatters } from "@/lib/format";
import { qrColors } from "@/theme/tokens";
import { useGlassUi } from "@/theme/use-theme-colors";

import { gatePassErrorMessage } from "./errors";
import type { StudentPass } from "./model";
import { usePassQr } from "./queries";

/** Small frosted action capsule with a glyph and a busy state ("Retry", "Get a new code"). */
function QrPillAction({
  icon: Icon,
  label,
  onPress,
  isLoading = false,
  accessibilityHint,
}: {
  icon: GlyphComponent;
  label: string;
  onPress: () => void;
  isLoading?: boolean;
  accessibilityHint?: string;
}) {
  const c = useGlassUi();
  return (
    <FrostPill
      onPress={() => {
        if (!isLoading) onPress();
      }}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={styles.pill}
    >
      {isLoading ? <ActivityIndicator size="small" color={c.pillInk} /> : <Icon size={16} color={c.pillInk} strokeWidth={2.2} />}
      <Text style={[styles.pillText, { color: c.pillInk }]} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </FrostPill>
  );
}

export function PassQrCard({
  pass,
  studentId,
  fmt,
  inset = 16 + 16,
}: {
  pass: StudentPass;
  studentId: string;
  fmt: Formatters;
  /** Horizontal space taken outside the QR tile on each side (page + card padding). */
  inset?: number;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const c = useGlassUi();
  const qr = usePassQr(studentId, pass.id, true);
  const size = Math.max(160, Math.min(width - 2 * (inset + 16), 280));
  const frame = [styles.frame, { minWidth: size + 32, minHeight: size + 32, borderColor: c.cardRim }];

  return (
    <View style={styles.root}>
      {qr.isLoading ? (
        <View
          style={[frame, { backgroundColor: c.fieldFill }]}
          accessibilityRole="progressbar"
          accessibilityLabel={t("gatePass.qr.preparing")}
        >
          <View style={{ width: size, height: size }}>
            <Skeleton className="h-full w-full rounded-xl" />
          </View>
        </View>
      ) : qr.isError ? (
        <View style={[frame, styles.errorFrame, { backgroundColor: c.fieldFill }]}>
          <View style={styles.inline} accessibilityRole="alert">
            <TriangleAlert size={16} color={c.dangerInk} strokeWidth={2} />
            <Text style={[styles.caption, styles.center, { color: c.dangerInk }]} maxFontSizeMultiplier={1.4}>
              {gatePassErrorMessage(qr.error, t)}
            </Text>
          </View>
          <QrPillAction icon={RotateCcw} label={t("common.retry")} onPress={qr.refresh} />
        </View>
      ) : qr.data ? (
        <View
          style={[frame, { backgroundColor: qrColors.background }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t("gatePass.qrLabel", { number: pass.pass_number || "" })}
        >
          <QrCode value={qr.data.qrPayload} size={size} />
        </View>
      ) : null}

      <View style={styles.inline}>
        <QrIcon size={16} color={c.accentInk} strokeWidth={2} />
        <Text style={[styles.caption, styles.center, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
          {t("gatePass.qr.showAtGate")}
        </Text>
      </View>

      {qr.data ? (
        <View style={styles.issued}>
          <Text style={[styles.small, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
            {t("gatePass.qr.issuedAt", { time: fmt.time(new Date(qr.data.issuedAt)) })}
          </Text>
          <QrPillAction
            icon={RefreshCw}
            label={t("gatePass.qr.newCode")}
            isLoading={qr.isFetching}
            accessibilityHint={t("gatePass.qr.newCodeHint")}
            onPress={qr.refresh}
          />
        </View>
      ) : null}

      {qr.data?.manualCode && pass.pass_number ? (
        <ManualVerification passNumber={pass.pass_number} manualCode={qr.data.manualCode} />
      ) : null}

      <Text style={[styles.small, styles.center, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
        {qr.data?.manualCode ? t("gatePass.qr.rotationNoteWithCode") : t("gatePass.qr.rotationNote")}
      </Text>
    </View>
  );
}

/**
 * GPM1: the pass number and the manual code issued with the QR, each
 * copyable, for the warden to type when the QR cannot be scanned. The raw
 * QR token is never shown.
 */
function ManualVerification({ passNumber, manualCode }: { passNumber: string; manualCode: string }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  return (
    <View style={[styles.panel, { backgroundColor: c.fieldFill, borderColor: c.fieldRim }]}>
      <View style={styles.panelTitle}>
        <KeyRound size={18} color={c.accentInk} strokeWidth={2} />
        <Text style={[styles.panelHeading, ink.title]} maxFontSizeMultiplier={1.4}>
          {t("gatePass.manual.title")}
        </Text>
      </View>
      <Text style={[styles.caption, ink.muted]} maxFontSizeMultiplier={1.4}>
        {t("gatePass.manual.hint")}
      </Text>
      <CopyableValue
        label={t("gatePass.manual.passNumber")}
        value={passNumber}
        copyLabel={t("gatePass.manual.copyPassNumber")}
        copiedMessage={t("gatePass.manual.passNumberCopied")}
      />
      <CopyableValue
        label={t("gatePass.manual.code")}
        value={manualCode}
        copyLabel={t("gatePass.manual.copyCode")}
        copiedMessage={t("gatePass.manual.codeCopied")}
      />
    </View>
  );
}

function CopyableValue({
  label,
  value,
  copyLabel,
  copiedMessage,
}: {
  label: string;
  value: string;
  copyLabel: string;
  copiedMessage: string;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const c = useGlassUi();
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      notify.success(copiedMessage);
    } catch {
      notify.error(t("gatePass.manual.copyFailed"));
    }
  };
  return (
    <View style={[styles.copyRow, { borderColor: c.divider }]}>
      <View style={styles.flex}>
        <Text style={[styles.eyebrow, { color: c.inkTertiary }]} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
        <Text style={[styles.code, { color: c.ink }]} numberOfLines={1} selectable maxFontSizeMultiplier={1.3}>
          {value}
        </Text>
      </View>
      <GlassFieldIconButton icon={Copy} accessibilityLabel={copyLabel} onPress={() => void copy()} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { alignItems: "center", gap: 12 },
  frame: {
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderCurve: "continuous",
  },
  errorFrame: { gap: 12 },
  inline: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8 },
  center: { flexShrink: 1, textAlign: "center" },
  caption: { fontSize: 11.6, lineHeight: 16 },
  small: { fontSize: 10.4, lineHeight: 14.4, fontVariant: ["tabular-nums"] },
  issued: { alignItems: "center", gap: 8 },
  pill: { alignSelf: "center", minHeight: 44, paddingHorizontal: 18, gap: 8 },
  pillText: { fontSize: 12, fontWeight: "700" },
  panel: { alignSelf: "stretch", gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderCurve: "continuous" },
  panelTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  panelHeading: { fontSize: 12.8, lineHeight: 16.8 },
  copyRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth * 2 },
  eyebrow: { fontSize: 9.6, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase" },
  code: { fontSize: 16, lineHeight: 20.8, fontWeight: "700", letterSpacing: 1, fontVariant: ["tabular-nums"] },
});
