/**
 * One payment (web payment row + finance-pdf `downloadReceiptPdf`),
 * role-agnostic and read-only:
 *
 * - Amount, status (colour + icon + label), a "Test payment" warning for
 *   simulated payments, refunded notes, and what to check on a payment the
 *   gateway flagged for review (`metadata.needs_reconciliation`).
 * - Details: receipt / reference number, date (property clock), method,
 *   reference, cheque date, resident; the invoice it paid (opens it); its
 *   refunds when the role can see refunds (each opens the refund).
 * - Share receipt: a PDF rendered ON THE DEVICE from RLS-scoped rows, for
 *   received payments only. Mobile never calls `generate-receipt` (V17 / B12:
 *   the receipt row is written server-side when the payment is recorded).
 */
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { Copy, FileText, Info, ReceiptText, SearchX, Undo2, UserRound } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  useNotify,
} from "@/design";
import { PaymentStatusPill, RefundStatusPill, TestPaymentPill, useFeeDates, useShareFeeDocument } from "@/features/fees/components";
import { isReceivedPayment, isSimulatedProvider, isUuid, paymentModeKey, paymentVisual, refundVisual } from "@/features/fees/model";
import { useStaffToday } from "@/features/staff/shared/today";

import { useFinance } from "../context";
import { paymentReviewLines } from "../model";
import { usePaymentDetail, type FinancePaymentDetail } from "../queries";
import { FinanceErrorState, TABULAR } from "../components/FinanceBits";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function PaymentDetailScreen({ paymentId, onBackFallback }: { paymentId: string | null; onBackFallback: () => void }) {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <PaymentDetail key={scope.propertyId} propertyId={scope.propertyId} paymentId={paymentId} onBackFallback={onBackFallback} />;
}

function PaymentDetail({
  propertyId,
  paymentId,
  onBackFallback,
}: {
  propertyId: string;
  paymentId: string | null;
  onBackFallback: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { scope, permissions: p } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const validId = isUuid(paymentId) ? paymentId : null;
  const q = usePaymentDetail(scope, validId, p.canViewRefunds);
  const detail = q.data ?? null;
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else onBackFallback();
  };

  let body: ReactNode;
  if (!p.canViewPayments || !validId || (q.isSuccess && !detail)) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("fees.receipt.notFoundTitle")}
          description={t("finance.paymentDetail.notFoundBody")}
          action={{ label: t("finance.back"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (q.isError && !detail) {
    body = (
      <Card>
        <FinanceErrorState
          error={q.error}
          title={t("fees.receipt.loadError")}
          onRetry={() => void q.refetch()}
          where="PaymentDetailScreen"
        />
      </Card>
    );
  } else if (!detail) {
    body = (
      <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </View>
    );
  } else {
    body = <PaymentDetailBody detail={detail} dates={dates} />;
  }

  return (
    <Screen
      bottomInset="tabs"
      refreshing={isPullRefreshing}
      onRefresh={() => {
        setPullRefreshing(true);
        void q.refetch().finally(() => setPullRefreshing(false));
      }}
      contentClassName="gap-4"
    >
      {body}
    </Screen>
  );
}

function PaymentDetailBody({ detail, dates }: { detail: FinancePaymentDetail; dates: ReturnType<typeof useFeeDates> }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { permissions: p, nav } = useFinance();
  const pay = detail.payment;
  const docs = useShareFeeDocument(pay.student_id, { includeContact: p.canSeeStudentContact });
  const fmt = dates.fmt;
  const v = paymentVisual(pay.status);
  const received = isReceivedPayment(pay.status);
  const isTest = isSimulatedProvider(pay.provider);
  const reference = pay.offline_reference || pay.provider_payment_ref;
  const name = pay.students?.full_name ?? t("finance.unknownResident");
  const amount = fmt.money(pay.amount_paise);
  const review = paymentReviewLines(pay);

  const rows: Array<[string, string]> = [
    [received ? t("fees.receipt.receiptNo") : t("fees.receipt.refNo"), pay.payment_number || "—"],
    [t("fees.receipt.date"), fmt.dateTime(pay.paid_at ?? pay.created_at)],
    [t("fees.receipt.method"), t(paymentModeKey(pay.mode))],
  ];
  if (reference) rows.push([pay.mode === "CHEQUE" ? t("fees.receipt.chequeNo") : t("fees.receipt.reference"), reference]);
  if (pay.cheque_date) rows.push([t("fees.receipt.chequeDate"), dates.day(pay.cheque_date)]);
  rows.push([t("finance.fields.resident"), name]);
  if (pay.students?.admission_number) rows.push([t("finance.fields.admission"), pay.students.admission_number]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(pay.payment_number);
      notify.success(t("fees.receipt.copied"));
    } catch {
      notify.error(t("fees.receipt.copyFailed"));
    }
  };

  const openStudent = nav.toStudent;
  const invoice = pay.invoices;

  return (
    <>
      <Reveal index={0}>
        <Card className="items-center gap-3 p-6" accessible accessibilityLabel={t("finance.paymentDetail.heroA11y", { amount, name, status: t(v.labelKey) })}>
          <IconWell icon={ReceiptText} tone={isTest ? "warning" : v.tone} size={56} shape="circle" />
          <Text variant="largeTitle" className="tracking-tight" style={TABULAR} accessibilityRole="header">
            {amount}
          </Text>
          <Text variant="subhead" color="muted" numberOfLines={1}>
            {name}
          </Text>
          <View className="flex-row flex-wrap items-center justify-center gap-2">
            <PaymentStatusPill status={pay.status} size="md" />
            {isTest ? <TestPaymentPill /> : null}
          </View>
        </Card>
      </Reveal>

      {review.length > 0 ? (
        <Banner
          tone="warning"
          title={t("finance.paymentDetail.review.title")}
          description={review
            .map((line) =>
              t(`finance.paymentDetail.review.${line.key}`, {
                amount: line.amountPaise === null ? "" : fmt.money(line.amountPaise),
              }),
            )
            .join(" ")}
        />
      ) : null}
      {isTest ? <Banner tone="warning" description={t("finance.paymentDetail.testBody")} /> : null}
      {pay.status === "REFUNDED" || pay.status === "PARTIALLY_REFUNDED" ? (
        <Banner
          tone="info"
          icon={Undo2}
          description={pay.status === "REFUNDED" ? t("fees.receipt.refundedFull") : t("fees.receipt.refundedPart")}
        />
      ) : null}

      <Reveal index={1}>
        <Card className="p-5">
          <View className="flex-row items-center justify-between pb-1">
            <Text variant="headline" accessibilityRole="header">
              {t("fees.receipt.detailsTitle")}
            </Text>
            <IconButton icon={Copy} haptic="selection" accessibilityLabel={t("fees.receipt.copy")} onPress={() => void copy()} />
          </View>
          {rows.map(([k, val], i) => (
            <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
          ))}
          {openStudent ? (
            <View className="pb-1 pt-3">
              <Button
                label={t("finance.openStudent")}
                icon={UserRound}
                variant="secondary"
                isFullWidth
                onPress={() => openStudent({ id: pay.student_id, name })}
              />
            </View>
          ) : null}
        </Card>
      </Reveal>

      {invoice && p.canViewInvoices ? (
        <Reveal index={2}>
          <Card padded={false}>
            <ListRow
              title={t("fees.receipt.againstInvoice", { number: invoice.invoice_number })}
              subtitle={t("fees.receipt.invoicePosition", {
                paid: fmt.money(invoice.paid_paise),
                total: fmt.money(invoice.total_paise),
                balance: fmt.money(invoice.balance_paise),
              })}
              leading={<IconWell icon={FileText} tone="info" size={40} shape="circle" />}
              onPress={() => nav.toInvoice(invoice.id)}
              accessibilityHint={t("finance.invoices.openHint")}
            />
          </Card>
        </Reveal>
      ) : null}

      {p.canViewRefunds && detail.refunds.length > 0 ? (
        <Reveal index={3}>
          <View className="gap-2">
            <Text variant="headline" className="px-1" accessibilityRole="header">
              {t("finance.paymentDetail.refundsTitle")}
            </Text>
            <Card padded={false}>
              {detail.refunds.map((r, i) => {
                const rv = refundVisual(r.status);
                const refundAmount = fmt.money(r.amount_paise);
                return (
                  <View key={r.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={r.refund_number}
                      subtitle={fmt.date(r.initiated_at)}
                      leading={<IconWell icon={Undo2} tone={rv.tone} size={36} shape="circle" />}
                      trailing={
                        <View className="items-end gap-1">
                          <Text variant="subhead" className="font-semibold" style={TABULAR}>
                            {refundAmount}
                          </Text>
                          <RefundStatusPill status={r.status} />
                        </View>
                      }
                      trailingAccessibilityLabel={`${refundAmount}, ${t(rv.labelKey)}`}
                      onPress={() => nav.toRefund(r.id)}
                      accessibilityHint={t("finance.paymentDetail.refundHint")}
                    />
                  </View>
                );
              })}
            </Card>
          </View>
        </Reveal>
      ) : null}

      {pay.notes?.trim() ? (
        <Card className="gap-1 p-5">
          <Text variant="headline" accessibilityRole="header">
            {t("fees.detail.notes")}
          </Text>
          <Text variant="subhead" color="muted">
            {pay.notes.trim()}
          </Text>
        </Card>
      ) : null}

      {received ? (
        <Button
          label={t("fees.documents.shareReceipt")}
          icon={ReceiptText}
          size="lg"
          isFullWidth
          isLoading={docs.busyId === pay.id}
          onPress={() => docs.shareReceipt(pay.id)}
        />
      ) : (
        <Banner tone="info" icon={Info} description={t("fees.receipt.onlySuccessful")} />
      )}
    </>
  );
}
