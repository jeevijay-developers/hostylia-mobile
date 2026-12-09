/**
 * Student gate-pass detail (Phase 2; web student.gate-pass.$id.tsx +
 * StudentGatePassDetailsScreen), pushed inside the Gate Pass tab Stack:
 * `/student/gate-pass/detail?id=<pass uuid>`.
 *
 * - Status card (web hero: tone icon, title, description incl. the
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
  type LucideIcon,
} from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  KeyValueRow,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  Timeline,
  useNotify,
} from "@/design";
import { CancelPassSheet, PassAlerts, PassQrCard, PassStatusPill } from "@/features/gate-pass/components";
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

function PassDetailsCard({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const number = pass.pass_number || t("gatePass.passFallback");
  const rows: Array<{ key: string; icon: LucideIcon; label: string; value: string }> = [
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
    <Card className="gap-1 p-5">
      <View className="flex-row items-center gap-2">
        <Text variant="title3" className="min-w-0 flex-1" numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }}>
          {number}
        </Text>
        {pass.pass_number ? (
          <IconButton
            icon={Copy}
            accessibilityLabel={t("gatePass.detail.copy")}
            haptic="selection"
            onPress={() => void copy()}
          />
        ) : null}
      </View>
      <View>
        {rows.map((row, i) => (
          <KeyValueRow key={row.key} icon={row.icon} label={row.label} value={row.value} hasDivider={i > 0} />
        ))}
      </View>
    </Card>
  );
}

function StatusCard({ pass, canWrite }: { pass: StudentPass; canWrite: boolean }) {
  const { t } = useTranslation();
  const visual = passVisual(pass);
  return (
    <Card className="flex-row items-start gap-4 p-5">
      <IconWell icon={visual.icon} tone={visual.tone} size={48} shape="circle" />
      <View className="min-w-0 flex-1 gap-1.5">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text variant="headline" accessibilityRole="header">
            {t(passHeroTitleKey(pass.status))}
          </Text>
          <PassStatusPill pass={pass} />
        </View>
        <Text variant="subhead" color="muted">
          {passStatusDescription(pass, canWrite, t)}
        </Text>
      </View>
    </Card>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={2} />
      <SkeletonCard lines={5} className="min-h-56" />
      <SkeletonCard lines={4} />
    </View>
  );
}

function StudentGatePassDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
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

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(studentTab.gatePass);
  };

  const isNotFound =
    !isValidPassId(passId) || (!student.isLoading && !studentId) || (passQ.isSuccess && !pass);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("gatePass.detail.notFoundTitle")}
          description={t("gatePass.detail.notFoundBody")}
          action={{ label: t("gatePass.detail.backToList"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (passQ.isError && !pass) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("gatePass.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void passQ.refetch() }}
          isCompact
        />
      </Card>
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
            <Card className="gap-3 p-5">
              <Text variant="headline">{t("gatePass.qr.title")}</Text>
              <PassQrCard pass={pass} studentId={studentId} fmt={fmt} />
            </Card>
          </Reveal>
        ) : null}
        <Reveal index={2}>
          <PassDetailsCard pass={pass} fmt={fmt} />
        </Reveal>
        <Reveal index={3}>
          <Card className="gap-4 p-5">
            <Text variant="headline">{t("gatePass.steps.title")}</Text>
            <Timeline steps={steps} />
          </Card>
        </Reveal>
        {canWrite && isCancellablePass(pass.status) ? (
          <Reveal index={4}>
            <Button
              label={t("gatePass.cancel.cta")}
              icon={CircleX}
              variant="danger-soft"
              size="lg"
              isFullWidth
              onPress={() => setCancelOpen(true)}
            />
          </Reveal>
        ) : null}
      </>
    );
  }

  return (
    <>
      <Screen
        refreshing={passQ.isRefetching}
        onRefresh={() => {
          void passQ.refetch();
          if (pass?.status === "REJECTED") void approvalsQ.refetch();
        }}
        contentClassName="gap-4"
      >
        {body}
      </Screen>
      {pass && studentId && canWrite ? (
        <CancelPassSheet pass={pass} studentId={studentId} isOpen={isCancelOpen} onOpenChange={setCancelOpen} />
      ) : null}
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentGatePassDetailRoute() {
  return (
    <StudentKycGate>
      <StudentGatePassDetailScreen />
    </StudentKycGate>
  );
}
