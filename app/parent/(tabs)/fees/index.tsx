/**
 * Parent Fees tab (V2-PLAN Phase 5 step 5; web /parent/payments =
 * ParentPaymentsScreen), for the SELECTED linked child only. Needs the
 * link's `can_view_finance` (ParentScopeGate shows "not shared" otherwise).
 *
 * - Child strip (whose fees these are, Switch).
 * - Hero: "Aarav's fees due" (outstanding balance of non-cancelled
 *   invoices, paise → ₹), overdue / pending / all-paid pill (colour + icon).
 * - Pay (the oldest overdue, else soonest pending invoice): a full-width
 *   button in the hero, the same weight as Home's. When the child's KYC is
 *   not verified (web locks Pay until it is), the button is shown locked with
 *   the reason under it; when the hostel has not turned on parent payments
 *   (`can_pay_fees` off), an info note says so.
 * - Quick actions: Receipts, Payment history.
 * - Next due strip, the invoices (status + year filters, Pay on each card),
 *   the latest payments (each opens its receipt; "See all").
 * - Pay → the student pay flow with the GUARDIAN payer: order from
 *   `razorpay-create-order` (B17 guardian lookup), native Razorpay checkout,
 *   paid only once the signed webhook row exists (confirmation sheet), one
 *   order at a time. Never optimistic.
 * - Links: `?pay=<token>` (Home "Pay") opens the invoice to pay first and starts
 *   paying there; `?invoiceId=` (fee notifications) opens that invoice.
 *   Each fires once.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, History, IndianRupee, Info, Lock, ReceiptText, ShieldAlert, Wallet } from "lucide-react-native";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  ActionGrid,
  Banner,
  Button,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
  type ActionItem,
} from "@/design";
import {
  FeesHero,
  FeesSkeleton,
  InvoiceBrowser,
  NextDueCard,
  PaymentRow,
  useFeeDates,
  usePayInvoice,
} from "@/features/fees/components";
import { isFeesQueryKey } from "@/features/fees/keys";
import { summariseInvoices } from "@/features/fees/model";
import { useStudentInvoices, useStudentPayments } from "@/features/fees/queries";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import { useParentFeesViewer } from "@/features/parent/fees";
import { isKycQueryKeyFor } from "@/features/parent/keys";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";
import { useToneColors } from "@/theme/use-theme-colors";

/** Payments shown on the overview before "See all" (web COLLAPSED_PAYMENTS). */
const RECENT_PAYMENTS = 4;

function ParentFees({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ pay?: string; invoiceId?: string }>();
  const studentId = child.student_id;
  const viewer = useParentFeesViewer(child);
  const warning = useToneColors("warning");
  const { tz, today } = usePropertyToday(child.property_id);
  const dates = useFeeDates(tz);
  const invoicesQ = useStudentInvoices(studentId);
  const paymentsQ = useStudentPayments(studentId);
  const payFlow = usePayInvoice(studentId, {
    payer: viewer.payer,
    prefill: viewer.prefill,
    webFeesUrl: viewer.webFeesUrl,
    documents: viewer.documents,
  });

  const rows = useMemo(() => invoicesQ.data ?? [], [invoicesQ.data]);
  const summary = useMemo(() => summariseInvoices(rows, today), [rows, today]);
  const hasData = invoicesQ.data !== undefined;
  const hasDue = hasData && summary.totalDuePaise > 0;
  const recent = (paymentsQ.data ?? []).slice(0, RECENT_PAYMENTS);

  // Fee notifications land with `?invoiceId=`: open that invoice once.
  const appliedInvoice = useRef<string | null>(null);
  useEffect(() => {
    const id = typeof params.invoiceId === "string" ? params.invoiceId : null;
    if (!id || appliedInvoice.current === id) return;
    appliedInvoice.current = id;
    router.setParams({ invoiceId: undefined });
    router.push({ pathname: parentStack.invoiceDetail, params: { id } });
  }, [params.invoiceId, router]);

  // Home "Pay" lands with `?pay=<token>` (a fresh token per tap, because
  // this tab stays mounted): once the invoices are known, open the one to pay
  // first and start paying there (the detail re-checks every rule).
  const appliedPay = useRef<string | null>(null);
  const payToken = typeof params.pay === "string" && params.pay ? params.pay : null;
  const payTargetId = summary.payTarget?.id ?? null;
  useEffect(() => {
    if (!payToken || appliedPay.current === payToken || !invoicesQ.isSuccess) return;
    appliedPay.current = payToken;
    router.setParams({ pay: undefined });
    if (payTargetId && viewer.canPay) {
      router.push({ pathname: parentStack.invoiceDetail, params: { id: payTargetId, pay: "1" } });
    }
  }, [invoicesQ.isSuccess, payTargetId, payToken, router, viewer.canPay]);

  const refreshing = scope.isRefetching || invoicesQ.isRefetching || paymentsQ.isRefetching;
  const onRefresh = () => {
    scope.refetch();
    void qc.invalidateQueries({
      predicate: (q) => (isFeesQueryKey(q.queryKey) && q.queryKey[1] === studentId) || isKycQueryKeyFor(q.queryKey, studentId),
    });
  };

  const payTarget = summary.payTarget;
  const actions: ActionItem[] = [
    {
      key: "receipts",
      label: t("fees.actions.receipts"),
      icon: ReceiptText,
      subtitle: t("parentFees.actions.receiptsSub"),
      tone: "success",
      onPress: () => viewer.open.payments({ mode: "receipts" }),
    },
    {
      key: "history",
      label: t("parentFees.actions.history"),
      icon: History,
      subtitle: t("parentFees.actions.historySub"),
      tone: "info",
      onPress: () => viewer.open.payments({ mode: "history" }),
    },
  ];

  // The one money action, full width in the hero (same weight as Home).
  // KYC / documents lock it in place, with the reason under it.
  let payFooter: ReactNode = null;
  if (hasDue && payTarget && child.can_pay_fees) {
    if (viewer.canPay) {
      payFooter = (
        <Button
          label={t("parentFees.actions.pay")}
          icon={IndianRupee}
          size="lg"
          isFullWidth
          haptic="impact"
          className="mt-1"
          accessibilityHint={t("fees.actions.payHint")}
          onPress={() => viewer.open.invoice(payTarget.id)}
        />
      );
    } else if (!viewer.isPayPending) {
      payFooter = (
        <View className="mt-1 gap-2">
          <Button label={t("parentFees.actions.pay")} icon={Lock} variant="outline" size="lg" isFullWidth isDisabled />
          <View className="flex-row items-start gap-2 px-1">
            <ShieldAlert size={16} color={warning.fg} strokeWidth={2} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="subhead" className="font-semibold">
                {t("parentFees.kycTitle")}
              </Text>
              <Text variant="footnote" color="muted">
                {viewer.payBlockedNote ?? t("parentFees.kycBody", { name: viewer.firstName })}
              </Text>
            </View>
          </View>
        </View>
      );
    }
  }

  let body;
  if (invoicesQ.isLoading) {
    body = <FeesSkeleton />;
  } else if (invoicesQ.isError && !hasData) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("parentFees.loadError")}
          description={t("parentScope.error.body")}
          action={{ label: t("common.retry"), onPress: () => void invoicesQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else {
    body = (
      <>
        <Reveal index={1}>
          <FeesHero
            title={t("parentFees.hero.title", { name: viewer.firstName })}
            totalDuePaise={summary.totalDuePaise}
            overdueCount={summary.overdueCount}
            pendingCount={summary.pendingCount}
            fmt={dates.fmt}
            footer={payFooter}
          />
        </Reveal>

        {hasDue && !child.can_pay_fees ? (
          <Banner tone="info" icon={Info} description={t("parentFees.payNotEnabled")} />
        ) : null}
        {invoicesQ.isError ? (
          <Banner
            tone="warning"
            icon={CircleAlert}
            title={t("fees.staleTitle")}
            action={{ label: t("common.retry"), onPress: () => void invoicesQ.refetch() }}
          />
        ) : null}

        <View className="gap-3">
          <SectionHeader title={t("parentFees.actions.title")} />
          <ActionGrid actions={actions} accessibilityLabel={t("parentFees.actions.title")} />
        </View>

        {summary.nextDue ? (
          <Reveal index={3}>
            <NextDueCard
              invoice={summary.nextDue}
              dates={dates}
              onPress={() => {
                if (summary.nextDue) viewer.open.invoice(summary.nextDue.id);
              }}
            />
          </Reveal>
        ) : null}

        <InvoiceBrowser
          rows={rows}
          today={today}
          dates={dates}
          canPay={viewer.canPay}
          payFlow={payFlow}
          onOpen={viewer.open.invoice}
          emptyBody={t("parentFees.emptyBody", { name: viewer.firstName })}
        />

        <View className="gap-3">
          <SectionHeader
            title={t("parentFees.recent.title")}
            actionLabel={(paymentsQ.data?.length ?? 0) > RECENT_PAYMENTS ? t("parentFees.recent.seeAll") : undefined}
            onAction={() => viewer.open.payments({ mode: "history" })}
            actionAccessibilityLabel={t("parentFees.recent.seeAllA11y")}
          />
          {paymentsQ.isLoading ? (
            <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
              <SkeletonListRow />
              <SkeletonListRow />
            </Card>
          ) : paymentsQ.isError && paymentsQ.data === undefined ? (
            <Banner
              tone="danger"
              icon={CircleAlert}
              title={t("parentFees.recent.loadError")}
              action={{ label: t("common.retry"), onPress: () => void paymentsQ.refetch() }}
            />
          ) : recent.length === 0 ? (
            <Card>
              <EmptyState
                icon={Wallet}
                title={t("fees.payments.emptyHistory")}
                description={t("parentFees.recent.emptyBody")}
                isCompact
              />
            </Card>
          ) : (
            <Card padded={false}>
              {recent.map((p, i) => (
                <View key={p.id}>
                  {i > 0 ? <ListSeparator /> : null}
                  <PaymentRow payment={p} dates={dates} onPress={() => viewer.open.receipt(p.id)} />
                </View>
              ))}
            </Card>
          )}
        </View>

        <Text variant="footnote" color="muted" className="px-2 text-center">
          {t("fees.pay.webhookNote")}
        </Text>
      </>
    );
  }

  return (
    <>
      <Screen refreshing={refreshing} onRefresh={onRefresh}>
        <Reveal index={0}>
          <ChildContextBar child={child} scope={scope} />
        </Reveal>
        {body}
      </Screen>
      {payFlow.element}
    </>
  );
}

export default function ParentFeesScreen() {
  return (
    <ParentScopeGate requireFlag="can_view_finance">
      {(child, scope) => <ParentFees key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
