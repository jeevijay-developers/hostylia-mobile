/**
 * One refund for staff (role-agnostic; admin Approvals → Refunds today, the
 * read-only accountant Refunds tab next): amount + status, the request (who
 * raised it, why, when, mode), the payment it comes from with what is left
 * of it, the lifecycle timeline, who did what, and the student's other
 * refunds.
 *
 * `canDecide` (Hostel Admin) adds the decision card on a PENDING_APPROVAL
 * refund: Approve (hidden on your own request, maker-checker) and Reject,
 * both through the confirm sheet (reason 3–500, no optimistic update).
 * A deposit refund waits in PENDING_VERIFICATION until the deposit is
 * cleared, which is done on web; the banner says so. After approval the
 * payout is completed on web (V2-PLAN §9): the card says so and links there,
 * with the gateway state while a payout is PROCESSING (web refundNotes).
 * Nothing here moves money.
 *
 * Deep link: REFUND_PENDING_APPROVAL notifications carry `refund_id`, which
 * opens this screen (`?id=`).
 */
import { useRouter } from "expo-router";
import {
  Check,
  ExternalLink,
  IndianRupee,
  Receipt,
  SearchX,
  UserRound,
  X,
} from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  ScreenRefreshControl,
  ScreenView,
  Skeleton,
  SkeletonCard,
  Text,
  Timeline,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { RefundStatusPill } from "@/features/fees/components";
import {
  isUuid,
  paymentModeKey,
  paymentVisual,
  refundTimeline,
  refundVisual,
  type StudentRefundRow,
} from "@/features/fees/model";
import { useStaffToday } from "@/features/staff/shared/today";
import { useFormatters } from "@/lib/format";
import { useOpenWebPage } from "@/hooks/use-open-web-page";

import { actorLabel, canDecideRefund, isOwnRefund, paymentRefundSplit, UNKNOWN_ACTOR } from "./model";
import { useRefundDetail, type RefundDetail, type RefundScope } from "./queries";
import { RefundDecisionSheet, refundModeLabel, type RefundDecisionTarget } from "./RefundDecisionSheet";
import { FinanceErrorState } from "../components/FinanceBits";

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padded={false} className="px-4 pb-1 pt-4">
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </Card>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
      <Card className="gap-3 p-5">
        <Skeleton className="h-9 w-2/5" />
        <Skeleton className="h-5 w-1/3" />
      </Card>
      <SkeletonCard lines={4} />
      <SkeletonCard lines={4} />
    </View>
  );
}

export interface RefundDetailScreenProps {
  scope: RefundScope;
  refundId: string | null;
  /** Hostel Admin: approve / reject a pending refund. */
  canDecide: boolean;
  /**
   * Name a parent who raised / acted on the refund (reads `guardians`).
   * Hostel Admin only: the Accountant never reads guardian data (S3), so a
   * parent there is labelled "Parent" with no name.
   */
  canSeeGuardianNames: boolean;
  /** Web page where approved refunds are paid out. */
  webRefundsUrl: string;
  /** Opens the student (admin student detail); omit to hide the link. */
  onOpenStudent?: (student: { id: string; name: string }) => void;
  onOpenRefund: (refundId: string) => void;
  /** Fallback when there is nothing to go back to. */
  onBackFallback: () => void;
}

export function RefundDetailScreen({
  scope,
  refundId,
  canDecide,
  canSeeGuardianNames,
  webRefundsUrl,
  onOpenStudent,
  onOpenRefund,
  onBackFallback,
}: RefundDetailScreenProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { userId } = useWorkspace();
  const day = useStaffToday(scope.propertyId);
  const fmt = useFormatters(day.tz);
  const bottomPadding = useScreenBottomPadding();
  const validId = isUuid(refundId) ? refundId : null;
  const detailQ = useRefundDetail(scope, validId, userId, { resolveGuardianNames: canSeeGuardianNames });
  const detail = detailQ.data ?? null;
  const [target, setTarget] = useState<RefundDecisionTarget | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const steps = useMemo(() => {
    if (!detail) return [];
    const r = detail.refund;
    const row: StudentRefundRow = {
      id: r.id,
      refund_number: r.refundNumber,
      payment_id: r.paymentId,
      amount_paise: r.amountPaise,
      reason: r.reason,
      status: r.status,
      decision_reason: r.decisionReason,
      initiated_at: r.initiatedAt,
      approved_at: r.approvedAt,
      requires_deposit_clearance: r.requiresDepositClearance,
      verified_at: r.verifiedAt,
      processing_started_at: r.processingStartedAt,
      completed_at: r.completedAt,
      failure_reason: r.failureReason,
      payments: detail.payment ? { payment_number: detail.payment.paymentNumber } : null,
    };
    return refundTimeline(row, t, fmt);
  }, [detail, t, fmt]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else onBackFallback();
  };

  let body: ReactNode;
  if (!validId || (detailQ.isSuccess && !detail)) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("refundsAdmin.detail.notFoundTitle")}
          description={t("refundsAdmin.detail.notFoundBody")}
          action={{ label: t("refundsAdmin.detail.back"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (detailQ.isError && !detail) {
    body = (
      <Card>
        <FinanceErrorState
          error={detailQ.error}
          title={t("refundsAdmin.detail.loadError")}
          onRetry={() => void detailQ.refetch()}
          where="RefundDetailScreen"
        />
      </Card>
    );
  } else if (!detail) {
    body = <DetailSkeleton />;
  } else {
    body = (
      <DetailBody
        detail={detail}
        steps={steps}
        canDecide={canDecide}
        userId={userId}
        fmt={fmt}
        webRefundsUrl={webRefundsUrl}
        onOpenStudent={onOpenStudent}
        onOpenRefund={onOpenRefund}
        onRefetch={() => void detailQ.refetch()}
        onDecide={(decision) => {
          const r = detail.refund;
          setTarget({
            id: r.id,
            refundNumber: r.refundNumber,
            amountPaise: r.amountPaise,
            studentName: detail.student?.fullName ?? null,
            admissionNumber: detail.student?.admissionNumber ?? null,
            mode: r.mode,
            reason: r.reason,
            initiatedAt: r.initiatedAt,
            initiatedBy: r.initiatedBy,
            initiatorLabel: actorLabel(detail.actors[r.initiatedBy] ?? UNKNOWN_ACTOR, t),
            decision,
          });
        }}
      />
    );
  }

  return (
    <ScreenView>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
        refreshControl={
          <ScreenRefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void detailQ.refetch().finally(() => setPullRefreshing(false));
            }}
          />
        }
      >
        {body}
      </ScrollView>
      {canDecide ? (
        <RefundDecisionSheet target={target} userId={userId} timeZone={day.tz} onClose={() => setTarget(null)} />
      ) : null}
    </ScreenView>
  );
}

function DetailBody({
  detail,
  steps,
  canDecide,
  userId,
  fmt,
  webRefundsUrl,
  onOpenStudent,
  onOpenRefund,
  onRefetch,
  onDecide,
}: {
  detail: RefundDetail;
  steps: ReturnType<typeof refundTimeline>;
  canDecide: boolean;
  userId: string | null;
  fmt: ReturnType<typeof useFormatters>;
  webRefundsUrl: string;
  onOpenStudent?: (student: { id: string; name: string }) => void;
  onOpenRefund: (refundId: string) => void;
  onRefetch: () => void;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const r = detail.refund;
  const isPending = canDecideRefund(r.status);
  const isOwn = isOwnRefund(r.initiatedBy, userId);
  const actor = (id: string | null) => actorLabel((id ? detail.actors[id] : undefined) ?? UNKNOWN_ACTOR, t);
  const amount = fmt.money(r.amountPaise);
  const studentName = detail.student?.fullName ?? t("refundsAdmin.unknownStudent");
  const split = detail.payment
    ? paymentRefundSplit(
        detail.payment.amountPaise,
        { id: r.id, amountPaise: r.amountPaise, status: r.status },
        detail.paymentRefunds,
      )
    : null;
  const openWeb = () => openWebPage(webRefundsUrl, onRefetch);
  const isGatewayPayout = r.status === "PROCESSING" && detail.payment?.provider === "easebuzz";
  const payoutError = r.status === "FAILED" || r.status === "PROCESSING" ? (r.failureReason ?? r.lastError) : null;

  return (
    <>
      <Reveal index={0}>
        <Card className="gap-3 p-5" accessible accessibilityLabel={t("refundsAdmin.detail.heroLabel", { amount, name: studentName, number: r.refundNumber })}>
          <View className="flex-row items-start justify-between gap-3">
            <IconWell icon={IndianRupee} tone={isPending ? "warning" : "neutral"} size={44} shape="circle" />
            <RefundStatusPill status={r.status} size="md" />
          </View>
          <Text variant="largeTitle" style={{ fontVariant: ["tabular-nums"] }}>
            {amount}
          </Text>
          <Text variant="subhead" color="muted">
            {t("refundsAdmin.detail.heroSub", { number: r.refundNumber, name: studentName })}
          </Text>
        </Card>
      </Reveal>

      {canDecide && isPending ? (
        <Reveal index={1}>
          <Card className="gap-3 p-5">
            <Text variant="headline" accessibilityRole="header">
              {t("refundsAdmin.detail.decideTitle")}
            </Text>
            <Text variant="subhead" color="muted">
              {isOwn ? t("approvals.refunds.ownNotice") : t("refundsAdmin.detail.decideBody")}
            </Text>
            <View className="gap-3">
              {isOwn ? null : (
                <Button label={t("approvals.approve")} icon={Check} size="lg" isFullWidth onPress={() => onDecide("approve")} />
              )}
              <Button
                label={t("approvals.reject")}
                icon={X}
                variant="danger-soft"
                size="lg"
                isFullWidth
                onPress={() => onDecide("reject")}
              />
            </View>
          </Card>
        </Reveal>
      ) : isPending ? (
        <Reveal index={1}>
          <Banner tone="info" description={t("refundsAdmin.detail.waitingAdmin")} />
        </Reveal>
      ) : r.status === "PENDING_VERIFICATION" ? (
        <Reveal index={1}>
          <Banner
            tone="warning"
            title={t("refundsAdmin.detail.clearanceTitle")}
            description={t(canDecide ? "refundsAdmin.detail.clearanceAdmin" : "refundsAdmin.detail.clearanceBody")}
            action={canDecide ? { label: t("refundsAdmin.continueOnWeb"), onPress: openWeb } : undefined}
          />
        </Reveal>
      ) : r.status === "APPROVED" || r.status === "PROCESSING" || r.status === "FAILED" ? (
        <Reveal index={1}>
          <Banner
            tone={r.status === "FAILED" ? "danger" : payoutError ? "warning" : "info"}
            icon={ExternalLink}
            title={t(`refundsAdmin.detail.payout.${r.status}`)}
            description={
              isGatewayPayout
                ? r.providerRefundRef
                  ? t("refundsAdmin.detail.gatewayWaiting", { ref: r.providerRefundRef })
                  : t("refundsAdmin.detail.gatewaySent")
                : t("refundsAdmin.detail.payoutBody")
            }
            action={{ label: t("refundsAdmin.continueOnWeb"), onPress: openWeb }}
          />
        </Reveal>
      ) : null}

      <Reveal index={2}>
        <SectionCard title={t("refundsAdmin.detail.requestTitle")}>
          <KeyValueRow label={t("approvals.fields.student")} value={studentName} />
          {detail.student?.admissionNumber ? (
            <KeyValueRow label={t("approvals.fields.admission")} value={detail.student.admissionNumber} hasDivider />
          ) : null}
          <KeyValueRow label={t("refundsAdmin.fields.raisedBy")} value={actor(r.initiatedBy)} hasDivider />
          <KeyValueRow label={t("approvals.fields.raised")} value={fmt.dateTime(r.initiatedAt)} hasDivider />
          <KeyValueRow label={t("approvals.fields.mode")} value={refundModeLabel(t, r.mode)} hasDivider />
          <KeyValueRow label={t("approvals.fields.requestReason")} value={r.reason} layout="stacked" hasDivider />
          {r.requiresDepositClearance ? (
            <KeyValueRow
              label={t("refundsAdmin.fields.deposit")}
              value={r.verifiedAt ? t("refundsAdmin.fields.depositCleared") : t("refundsAdmin.fields.depositPending")}
              hasDivider
            />
          ) : null}
          {onOpenStudent && detail.student ? (
            <View className="pb-3 pt-1">
              <Button
                label={t("refundsAdmin.detail.openStudent")}
                icon={UserRound}
                variant="secondary"
                isFullWidth
                onPress={() => {
                  if (detail.student) onOpenStudent({ id: detail.student.id, name: detail.student.fullName });
                }}
              />
            </View>
          ) : null}
        </SectionCard>
      </Reveal>

      <Reveal index={3}>
        <SectionCard title={t("refundsAdmin.detail.paymentTitle")}>
          {detail.payment && split ? (
            <>
              <KeyValueRow label={t("refundsAdmin.fields.payment")} value={detail.payment.paymentNumber} />
              <KeyValueRow
                label={t("refundsAdmin.fields.paidOn")}
                value={detail.payment.paidAt ? fmt.dateTime(detail.payment.paidAt) : "—"}
                hasDivider
              />
              <KeyValueRow label={t("refundsAdmin.fields.method")} value={t(paymentModeKey(detail.payment.mode))} hasDivider />
              <KeyValueRow
                label={t("refundsAdmin.fields.paymentStatus")}
                value={t(paymentVisual(detail.payment.status).labelKey)}
                hasDivider
              />
              <KeyValueRow
                label={t("refundsAdmin.fields.paymentAmount")}
                value={fmt.money(detail.payment.amountPaise)}
                valueAlign="right"
                hasDivider
              />
              <KeyValueRow
                label={t("refundsAdmin.fields.otherRefunds")}
                value={fmt.money(split.otherHeldPaise)}
                valueAlign="right"
                hasDivider
              />
              <KeyValueRow label={t("refundsAdmin.fields.thisRefund")} value={amount} valueAlign="right" hasDivider />
              <KeyValueRow
                label={t("refundsAdmin.fields.leftAfter")}
                value={fmt.money(split.remainingAfterPaise)}
                valueAlign="right"
                isStrong
                hasDivider
              />
            </>
          ) : (
            <View className="py-3">
              <Text variant="subhead" color="muted">
                {t("refundsAdmin.detail.paymentHidden")}
              </Text>
            </View>
          )}
        </SectionCard>
      </Reveal>

      <Reveal index={4}>
        <Card className="gap-3 p-5">
          <Text variant="headline" accessibilityRole="header">
            {t("refundsAdmin.detail.timelineTitle")}
          </Text>
          <Timeline steps={steps} />
        </Card>
      </Reveal>

      <Reveal index={5}>
        <SectionCard title={t("refundsAdmin.detail.peopleTitle")}>
          <KeyValueRow label={t("refundsAdmin.fields.raisedBy")} value={actor(r.initiatedBy)} />
          {r.verifiedBy ? (
            <>
              <KeyValueRow label={t("refundsAdmin.fields.verifiedBy")} value={actor(r.verifiedBy)} hasDivider />
              {r.verificationNotes ? (
                <KeyValueRow label={t("refundsAdmin.fields.verificationNotes")} value={r.verificationNotes} layout="stacked" hasDivider />
              ) : null}
            </>
          ) : null}
          {r.approvedBy ? (
            <>
              <KeyValueRow
                label={r.status === "REJECTED" ? t("refundsAdmin.fields.rejectedBy") : t("refundsAdmin.fields.approvedBy")}
                value={actor(r.approvedBy)}
                hasDivider
              />
              {r.approvedAt ? (
                <KeyValueRow label={t("refundsAdmin.fields.decidedOn")} value={fmt.dateTime(r.approvedAt)} hasDivider />
              ) : null}
              {r.decisionReason ? (
                <KeyValueRow label={t("refundsAdmin.fields.decisionReason")} value={r.decisionReason} layout="stacked" hasDivider />
              ) : null}
            </>
          ) : null}
          {r.processingStartedBy ? (
            <KeyValueRow label={t("refundsAdmin.fields.payoutBy")} value={actor(r.processingStartedBy)} hasDivider />
          ) : null}
          {r.providerRefundRef ? (
            <KeyValueRow label={t("refundsAdmin.fields.providerRef")} value={r.providerRefundRef} hasDivider />
          ) : null}
          {payoutError ? (
            <KeyValueRow
              label={t(r.status === "FAILED" ? "refundsAdmin.fields.failure" : "refundsAdmin.fields.lastError")}
              value={payoutError}
              layout="stacked"
              hasDivider
            />
          ) : null}
        </SectionCard>
      </Reveal>

      {detail.studentRefunds.length > 0 ? (
        <Reveal index={6}>
          <View className="gap-2">
            <Text variant="footnote" color="muted" className="px-1" accessibilityRole="header">
              {t("refundsAdmin.detail.otherTitle", { name: studentName })}
            </Text>
            <Card padded={false}>
              {detail.studentRefunds.map((s, i) => (
                <View key={s.id}>
                  {i > 0 ? <ListSeparator isInset /> : null}
                  <ListRow
                    title={s.refundNumber}
                    subtitle={fmt.date(s.initiatedAt)}
                    leading={<IconWell icon={Receipt} tone="neutral" size={36} shape="circle" />}
                    trailing={
                      <View className="items-end gap-1">
                        <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                          {fmt.money(s.amountPaise)}
                        </Text>
                        <RefundStatusPill status={s.status} />
                      </View>
                    }
                    trailingAccessibilityLabel={`${fmt.money(s.amountPaise)}, ${t(refundVisual(s.status).labelKey)}`}
                    onPress={() => onOpenRefund(s.id)}
                    accessibilityHint={t("refundsAdmin.list.openHint")}
                  />
                </View>
              ))}
            </Card>
          </View>
        </Reveal>
      ) : null}
    </>
  );
}
