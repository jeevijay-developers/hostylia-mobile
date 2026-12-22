/**
 * Student gate-pass detail — Liquid Glass (2026-12; web student.gate-pass.$id.tsx +
 * StudentGatePassDetailsScreen), pushed inside the Gate Pass tab Stack:
 * `/student/gate-pass/detail?id=<pass uuid>`.
 *
 * Over the ambient ground, under a glass back header:
 * - Status card (tone well, title, status chip, description incl. the
 *   rejection reason) plus overdue / leave-window / late alerts.
 * - The rotating QR when the student can write and the pass is APPROVED /
 *   ACTIVE (web: canWrite && isScannable).
 * - Details: pass number (copy), destination, out, expected back, reason,
 *   actual out / in, on the property's clock.
 * - Request timeline (web GatePassTimeline; the rejection time comes from
 *   gate_pass_approvals).
 * - Cancel while PENDING_* / APPROVED (web canWrite && isCancellable).
 * - Not found (bad id, or not the student's own: RLS returns no row), error
 *   + retry, skeleton; live via the tabs layout's realtime; pull to refresh.
 */
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowRightLeft,
  CalendarDays,
  CircleAlert,
  CircleX,
  Copy,
  FileText,
  LogIn,
  LogOut,
  MapPin,
  SearchX,
} from "lucide-react-native";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  EmptyState,
  FrostCard,
  GlassCardTitle,
  GlassDivider,
  GlassFieldIconButton,
  GlassIconWell,
  GlassScreen,
  GlassScreenHeader,
  GlassSkeletonCard,
  GlowButton,
  PAGE_PADDING,
  Reveal,
  Timeline,
  useGlassInk,
  useGlassToneGlyph,
  useNotify,
  type GlyphComponent,
} from "@/design";
import {
  CancelPassSheet,
  PassAlerts,
  PassQrCard,
  PassStatusChip,
} from "@/features/gate-pass/components";
import {
  isCancellablePass,
  isScannablePass,
  passHeroTitleKey,
  passStatusDescription,
  passTimeline,
  passVisual,
  type StudentPass,
} from "@/features/gate-pass/model";
import {
  isValidPassId,
  useGatePassApprovals,
  useMyGatePass,
  usePropertyGateSettings,
} from "@/features/gate-pass/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useFormatters, type Formatters } from "@/lib/format";
import { DEFAULT_PROPERTY_TZ } from "@/lib/property-time";
import { studentTab } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useGlassUi } from "@/theme/use-theme-colors";

const CARD_PADDING = 16;

/** "icon  Label / value" fact line inside the details card. */
function FactRow({ icon: Icon, label, value }: { icon: GlyphComponent; label: string; value: string }) {
  const c = useGlassUi();
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon size={22} color={c.accentInk} strokeWidth={1.8} />
      <View style={styles.factText}>
        <Text style={[styles.factLabel, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
        <Text style={[styles.factValue, { color: c.ink }]} selectable maxFontSizeMultiplier={1.3}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function PassDetailsCard({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const ink = useGlassInk();
  const number = pass.pass_number || t("gatePass.passFallback");
  const rows: Array<{ key: string; icon: GlyphComponent; label: string; value: string }> = [
    {
      key: "destination",
      icon: MapPin,
      label: t("gatePass.detail.destination"),
      value: pass.destination?.trim() || t("gatePass.detail.notGiven"),
    },
    { key: "out", icon: CalendarDays, label: t("gatePass.detail.outAt"), value: fmt.dateTime(pass.out_at) },
    {
      key: "back",
      icon: ArrowRightLeft,
      label: t("gatePass.detail.expectedBack"),
      value: fmt.dateTime(pass.expected_in_at),
    },
    { key: "reason", icon: FileText, label: t("gatePass.detail.reason"), value: pass.reason },
  ];
  if (pass.actual_out_at) {
    rows.push({ key: "actualOut", icon: LogOut, label: t("gatePass.detail.actualOut"), value: fmt.dateTime(pass.actual_out_at) });
  }
  if (pass.actual_in_at) {
    rows.push({ key: "actualIn", icon: LogIn, label: t("gatePass.detail.actualIn"), value: fmt.dateTime(pass.actual_in_at) });
  }

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(pass.pass_number);
      notify.success(t("gatePass.detail.copied"));
    } catch {
      notify.error(t("gatePass.detail.copyFailed"));
    }
  };

  return (
    <FrostCard radius={22} style={styles.card}>
      <View style={styles.numberRow}>
        <Text style={[styles.number, ink.title]} numberOfLines={1} selectable maxFontSizeMultiplier={1.3}>
          {number}
        </Text>
        {pass.pass_number ? (
          <GlassFieldIconButton icon={Copy} accessibilityLabel={t("gatePass.detail.copy")} onPress={() => void copy()} />
        ) : null}
      </View>
      {rows.map((row) => (
        <Fragment key={row.key}>
          <GlassDivider />
          <FactRow icon={row.icon} label={row.label} value={row.value} />
        </Fragment>
      ))}
    </FrostCard>
  );
}

function StatusCard({ pass, canWrite }: { pass: StudentPass; canWrite: boolean }) {
  const { t } = useTranslation();
  const ink = useGlassInk();
  const visual = passVisual(pass);
  const glyph = useGlassToneGlyph(visual.tone);
  return (
    <FrostCard radius={22} style={[styles.card, styles.statusCard]}>
      <GlassIconWell icon={visual.icon} color={glyph.color} fill={glyph.fill} size={56} iconSize={28} />
      <View style={styles.statusText}>
        <Text style={[styles.statusTitle, ink.title]} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
          {t(passHeroTitleKey(pass.status))}
        </Text>
        <PassStatusChip pass={pass} size="sm" />
        <Text style={[styles.statusBody, ink.muted]} maxFontSizeMultiplier={1.4}>
          {passStatusDescription(pass, canWrite, t)}
        </Text>
      </View>
    </FrostCard>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View style={styles.stack} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <GlassSkeletonCard lines={2} />
      <GlassSkeletonCard lines={5} minHeight={196} />
      <GlassSkeletonCard lines={4} />
    </View>
  );
}

/** Back to the previous screen, or to the Gate Pass list when opened from a link. */
function useGatePassBack(): () => void {
  const router = useRouter();
  return () => {
    if (router.canGoBack()) router.back();
    else router.replace(studentTab.gatePass);
  };
}

function StudentGatePassDetailScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const passId = typeof params.id === "string" ? params.id : null;
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const settings = usePropertyGateSettings(student.data?.property_id);
  const fmt = useFormatters(settings.data?.tz ?? DEFAULT_PROPERTY_TZ);
  const permissions = useStudentPermissions();
  // Not before the bag loads: an absent key means "allowed", and the QR is a write.
  const canWrite = !permissions.isLoading && permissions.can("gate_passes", "edit");
  const passQ = useMyGatePass(studentId, passId);
  const pass = passQ.data ?? null;
  const approvalsQ = useGatePassApprovals(studentId, pass?.id, pass?.status === "REJECTED");
  const [isCancelOpen, setCancelOpen] = useState(false);

  const steps = useMemo(
    () => (pass ? passTimeline(pass, t, fmt, approvalsQ.isSuccess ? approvalsQ.data : undefined) : []),
    [pass, t, fmt, approvalsQ.isSuccess, approvalsQ.data],
  );

  const goBack = useGatePassBack();

  const isNotFound =
    !isValidPassId(passId) || (!student.isLoading && !studentId) || (passQ.isSuccess && !pass);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <FrostCard>
        <EmptyState
          icon={SearchX}
          title={t("gatePass.detail.notFoundTitle")}
          description={t("gatePass.detail.notFoundBody")}
          action={{ label: t("gatePass.detail.backToList"), onPress: goBack }}
          isCompact
        />
      </FrostCard>
    );
  } else if (passQ.isError && !pass) {
    body = (
      <FrostCard>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("gatePass.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void passQ.refetch() }}
          isCompact
        />
      </FrostCard>
    );
  } else if (!pass || !studentId) {
    body = <DetailSkeleton />;
  } else {
    body = (
      <>
        <Reveal index={0}>
          <StatusCard pass={pass} canWrite={canWrite} />
        </Reveal>
        <PassAlerts pass={pass} fmt={fmt} />
        {canWrite && isScannablePass(pass.status) ? (
          <Reveal index={1}>
            <FrostCard radius={22} style={styles.card}>
              <GlassCardTitle title={t("gatePass.qr.title")} />
              <PassQrCard pass={pass} studentId={studentId} fmt={fmt} inset={PAGE_PADDING + CARD_PADDING} />
            </FrostCard>
          </Reveal>
        ) : null}
        <Reveal index={2}>
          <PassDetailsCard pass={pass} fmt={fmt} />
        </Reveal>
        <Reveal index={3}>
          <FrostCard radius={22} style={styles.card}>
            <GlassCardTitle title={t("gatePass.steps.title")} />
            <Timeline steps={steps} />
          </FrostCard>
        </Reveal>
        {canWrite && isCancellablePass(pass.status) ? (
          <Reveal index={4}>
            <GlowButton
              variant="danger-outline"
              icon={CircleX}
              label={t("gatePass.cancel.cta")}
              haptic="selection"
              onPress={() => setCancelOpen(true)}
            />
          </Reveal>
        ) : null}
      </>
    );
  }

  return (
    <>
      <GlassScreen
        header={<GlassScreenHeader title={t("gatePass.detail.title")} onBack={goBack} />}
        contentClassName="gap-4"
        refreshing={passQ.isRefetching}
        onRefresh={() => {
          void passQ.refetch();
          if (pass?.status === "REJECTED") void approvalsQ.refetch();
        }}
      >
        {body}
      </GlassScreen>
      {pass && studentId && canWrite ? (
        <CancelPassSheet pass={pass} studentId={studentId} isOpen={isCancelOpen} onOpenChange={setCancelOpen} />
      ) : null}
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentGatePassDetailRoute() {
  const { t } = useTranslation();
  const goBack = useGatePassBack();
  return (
    <StudentKycGate header={<GlassScreenHeader title={t("gatePass.detail.title")} onBack={goBack} />}>
      <StudentGatePassDetailScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 16 },
  card: { padding: CARD_PADDING, gap: 12 },
  statusCard: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  statusText: { flex: 1, minWidth: 0, gap: 6, alignItems: "flex-start" },
  statusTitle: { fontSize: 15.2, lineHeight: 20 },
  statusBody: { fontSize: 12, lineHeight: 16.8, alignSelf: "stretch" },
  numberRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  number: { flex: 1, fontSize: 16.8, lineHeight: 21.6, letterSpacing: 0.3, fontVariant: ["tabular-nums"] },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingVertical: 2 },
  factText: { flex: 1, minWidth: 0, gap: 2 },
  factLabel: { fontSize: 10.8, lineHeight: 14.4 },
  factValue: { fontSize: 12.8, lineHeight: 17.6, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
