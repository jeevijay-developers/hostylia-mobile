/**
 * One refund request (Phase 2; web StudentRefundHistory row, expanded),
 * pushed inside the Fees tab Stack: `/student/fees/refund?id=<refund uuid>`.
 *
 * Read-only by design (web: no approve / process actions for students):
 * amount, status, the payment it is against, the student's reason, the
 * decision reason, and the lifecycle timeline (requested → deposit check →
 * decision → processing → paid out / failed / rejected / cancelled).
 * Refunds are not in the realtime publication: REFUND_* notifications and
 * pull to refresh re-read it.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, SearchX } from "lucide-react-native";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  Timeline,
} from "@/design";
import { RefundStatusPill, useFeeDates } from "@/features/fees/components";
import { isUuid, refundTimeline, refundVisual } from "@/features/fees/model";
import { useStudentRefunds } from "@/features/fees/queries";
import { StudentKycGate } from "@/features/student/kyc/components";
import { usePropertyTimezone } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

function StudentRefundDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const refundId = typeof params.id === "string" ? params.id : null;
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const tzQ = usePropertyTimezone(student.data?.property_id);
  const { fmt } = useFeeDates(tzQ.data);
  // The list holds every field the detail shows (≤ 100 rows): one shared read.
  const q = useStudentRefunds(studentId);
  const refund = useMemo(() => (q.data ?? []).find((r) => r.id === refundId) ?? null, [q.data, refundId]);
  const steps = useMemo(() => (refund ? refundTimeline(refund, t, fmt) : []), [refund, t, fmt]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(studentStack.refunds);
  };

  const isNotFound = !isUuid(refundId) || (!student.isLoading && !studentId) || (q.isSuccess && !refund);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("fees.refunds.notFoundTitle")}
          description={t("fees.refunds.notFoundBody")}
          action={{ label: t("fees.refunds.backToList"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (q.isError && !refund) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.refunds.loadError")}
          action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!refund) {
    body = (
      <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </View>
    );
  } else {
    const v = refundVisual(refund.status);
    const rows: Array<[string, string]> = [
      [t("fees.refunds.number"), refund.refund_number || t("fees.refunds.numberPending")],
      [t("fees.refunds.payment"), refund.payments?.payment_number ?? "—"],
      [t("fees.refunds.requested"), fmt.dateTime(refund.initiated_at)],
      [t("fees.refunds.reason"), refund.reason],
    ];
    if (refund.decision_reason?.trim()) rows.push([t("fees.refunds.decision"), refund.decision_reason.trim()]);
    body = (
      <>
        <Reveal index={0}>
          <Card className="items-center gap-3 p-6">
            <IconWell icon={v.icon} tone={v.tone} size={56} shape="circle" />
            <Text variant="largeTitle" className="tracking-tight" style={TABULAR} accessibilityRole="header">
              {fmt.money(refund.amount_paise)}
            </Text>
            <RefundStatusPill status={refund.status} size="md" />
            <Text variant="subhead" color="muted" className="text-center">
              {t(`fees.refunds.statusBody.${refund.status}`, { defaultValue: "" })}
            </Text>
          </Card>
        </Reveal>
        <Reveal index={1}>
          <Card className="p-5">
            {rows.map(([k, val], i) => (
              <KeyValueRow layout="stacked" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
            ))}
          </Card>
        </Reveal>
        <Reveal index={2}>
          <Card className="gap-4 p-5">
            <Text variant="headline">{t("fees.refunds.timelineTitle")}</Text>
            <Timeline steps={steps} />
          </Card>
        </Reveal>
      </>
    );
  }

  return (
    <AmbientGround>
      <Screen
        className="bg-transparent"
        refreshing={q.isRefetching}
        onRefresh={() => void q.refetch()}
        contentClassName="gap-4"
      >
        {body}
      </Screen>
    </AmbientGround>
  );
}

export default function StudentRefundDetailRoute() {
  return (
    <StudentKycGate>
      <StudentRefundDetailScreen />
    </StudentKycGate>
  );
}
