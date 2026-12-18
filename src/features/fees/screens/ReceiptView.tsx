/**
 * Payment / receipt detail (web PaymentHistorySheet item + finance-pdf
 * `downloadReceiptPdf`), shared by the student (`/student/fees/receipt?id=`)
 * and parent (`/parent/fees/receipt?id=`) Fees tabs through a `FeesViewer`.
 *
 * - Amount, status, and a "Test payment" warning for simulated payments.
 * - Details: receipt / reference number, date (property clock), method,
 *   reference, cheque date, the invoice it paid (opens the invoice), notes.
 * - Share receipt (PDF rendered on the device, V17; never `generate-receipt`)
 *   for received payments only; otherwise a note that receipts are issued
 *   for successful payments.
 */
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { CircleAlert, Copy, FileText, Info, ReceiptText, SearchX, Undo2 } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  KeyValueRow,
  ListRow,
  Reveal,
  Screen,
  Text,
  useNotify,
} from "@/design";
import { usePropertyTimezone } from "@/lib/property-time";

import { FeeDetailSkeleton, PaymentStatusPill, TestPaymentPill, useFeeDates, useShareFeeDocument } from "../components";
import { isReceivedPayment, isSimulatedProvider, isUuid, paymentModeKey, paymentVisual } from "../model";
import { useStudentPayment } from "../queries";
import type { FeesViewer } from "../viewer";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export function ReceiptView({
  viewer,
  paymentId,
  isGlassGround = false,
}: {
  viewer: FeesViewer;
  paymentId: string | null;
  /** Sit on the ambient Liquid Glass ground (student Fees tab). */
  isGlassGround?: boolean;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { studentId } = viewer;
  const tzQ = usePropertyTimezone(viewer.propertyId);
  const dates = useFeeDates(tzQ.data);
  const q = useStudentPayment(studentId, paymentId);
  const docs = useShareFeeDocument(studentId, viewer.documents);
  const pay = q.data ?? null;
  const router = useRouter();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else viewer.open.feesTab();
  };

  const isNotFound = !isUuid(paymentId) || (!viewer.isStudentLoading && !studentId) || (q.isSuccess && !pay);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("fees.receipt.notFoundTitle")}
          description={viewer.copy.receiptNotFound}
          action={{ label: t("fees.detail.backToFees"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (q.isError && !pay) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.receipt.loadError")}
          action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!pay) {
    body = <FeeDetailSkeleton cards={2} />;
  } else {
    const v = paymentVisual(pay.status);
    const received = isReceivedPayment(pay.status);
    const isTest = isSimulatedProvider(pay.provider);
    const reference = pay.offline_reference || pay.provider_payment_ref;
    const rows: Array<[string, string]> = [
      [received ? t("fees.receipt.receiptNo") : t("fees.receipt.refNo"), pay.payment_number],
      [t("fees.receipt.date"), dates.fmt.dateTime(pay.paid_at ?? pay.created_at)],
      [t("fees.receipt.method"), t(paymentModeKey(pay.mode))],
    ];
    if (reference) rows.push([pay.mode === "CHEQUE" ? t("fees.receipt.chequeNo") : t("fees.receipt.reference"), reference]);
    if (pay.cheque_date) rows.push([t("fees.receipt.chequeDate"), dates.day(pay.cheque_date)]);

    const copy = async () => {
      try {
        await Clipboard.setStringAsync(pay.payment_number);
        notify.success(t("fees.receipt.copied"));
      } catch {
        notify.error(t("fees.receipt.copyFailed"));
      }
    };

    body = (
      <>
        <Reveal index={0}>
          <Card className="items-center gap-3 p-6">
            <IconWell icon={ReceiptText} tone={isTest ? "warning" : v.tone} size={56} shape="circle" />
            <Text variant="largeTitle" className="tracking-tight" style={TABULAR} accessibilityRole="header">
              {dates.fmt.money(pay.amount_paise)}
            </Text>
            <View className="flex-row flex-wrap items-center justify-center gap-2">
              <PaymentStatusPill status={pay.status} size="md" />
              {isTest ? <TestPaymentPill /> : null}
            </View>
          </Card>
        </Reveal>

        {isTest ? <Banner tone="warning" description={t("fees.payments.testBody")} /> : null}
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
              <Text variant="headline">{t("fees.receipt.detailsTitle")}</Text>
              <IconButton
                icon={Copy}
                haptic="selection"
                accessibilityLabel={t("fees.receipt.copy")}
                onPress={() => void copy()}
              />
            </View>
            {rows.map(([k, val], i) => (
              <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
            ))}
          </Card>
        </Reveal>

        {pay.invoice_id && pay.invoices ? (
          <Reveal index={2}>
            <Card padded={false}>
              <ListRow
                title={t("fees.receipt.againstInvoice", { number: pay.invoices.invoice_number })}
                subtitle={t("fees.receipt.invoicePosition", {
                  paid: dates.fmt.money(pay.invoices.paid_paise),
                  total: dates.fmt.money(pay.invoices.total_paise),
                  balance: dates.fmt.money(pay.invoices.balance_paise),
                })}
                leading={<IconWell icon={FileText} tone="brand" size={40} shape="circle" />}
                onPress={() => {
                  if (pay.invoice_id) viewer.open.invoice(pay.invoice_id);
                }}
              />
            </Card>
          </Reveal>
        ) : null}

        {pay.notes?.trim() ? (
          <Card className="gap-1 p-5">
            <Text variant="headline">{t("fees.detail.notes")}</Text>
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

  return (
    <AmbientGround isOn={isGlassGround}>
      <Screen
        className={isGlassGround ? "bg-transparent" : undefined}
        refreshing={q.isRefetching}
        onRefresh={() => void q.refetch()}
        contentClassName="gap-4"
      >
        {body}
      </Screen>
    </AmbientGround>
  );
}
