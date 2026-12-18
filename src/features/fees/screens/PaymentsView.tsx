/**
 * Payment history and receipts (web PaymentHistorySheet / parent
 * ParentPaymentHistory), shared by the student
 * (`/student/fees/payments?mode=history|receipts[&invoiceId=]`) and parent
 * (`/parent/fees/payments?…`) Fees tabs through a `FeesViewer`.
 *
 * - History: every payment (any status), newest first.
 * - Receipts: only received payments (CAPTURED, PARTIALLY_REFUNDED,
 *   REFUNDED: a receipt exists for them); optionally narrowed to one invoice
 *   (from an invoice with several receipts), with "Show all".
 * - Each row opens the receipt detail (share the PDF there). Simulated
 *   payments carry a "Test payment" marker. Latest 50 (web PAYMENT_LIMIT).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Info, ReceiptText, Wallet, X } from "lucide-react-native";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SegmentedControl,
  SkeletonListRow,
  Text,
} from "@/design";
import { usePropertyTimezone } from "@/lib/property-time";

import { PaymentRow, useFeeDates } from "../components";
import { isReceivedPayment, isUuid } from "../model";
import { PAYMENT_LIMIT, useStudentPayments } from "../queries";
import type { FeesViewer, PaymentsMode } from "../viewer";

export function PaymentsView({
  viewer,
  header,
  isGlassGround = false,
}: {
  viewer: FeesViewer;
  header?: ReactNode;
  /** Sit on the ambient Liquid Glass ground (student Fees tab). */
  isGlassGround?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; invoiceId?: string }>();
  const mode: PaymentsMode = params.mode === "receipts" ? "receipts" : "history";
  const invoiceId = isUuid(params.invoiceId) ? params.invoiceId : null;
  const { studentId } = viewer;
  const tzQ = usePropertyTimezone(viewer.propertyId);
  const dates = useFeeDates(tzQ.data);
  const q = useStudentPayments(studentId);

  const all = useMemo(() => q.data ?? [], [q.data]);
  const rows = useMemo(
    () =>
      all.filter(
        (p) =>
          (mode === "history" || isReceivedPayment(p.status)) &&
          (mode === "history" || !invoiceId || p.invoice_id === invoiceId),
      ),
    [all, mode, invoiceId],
  );
  const filterInvoiceNumber = invoiceId
    ? (all.find((p) => p.invoice_id === invoiceId)?.invoices?.invoice_number ?? null)
    : null;

  const setMode = (next: PaymentsMode) =>
    router.setParams({ mode: next, invoiceId: next === "receipts" ? (invoiceId ?? undefined) : undefined });

  let list: ReactNode;
  if (q.isLoading || viewer.isStudentLoading) {
    list = (
      <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </Card>
    );
  } else if (q.isError && all.length === 0) {
    list = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.payments.loadError")}
          action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (rows.length === 0) {
    list = (
      <Card>
        <EmptyState
          icon={mode === "receipts" ? ReceiptText : Wallet}
          title={
            invoiceId && mode === "receipts"
              ? t("fees.payments.emptyInvoice")
              : mode === "receipts"
                ? t("fees.payments.emptyReceipts")
                : t("fees.payments.emptyHistory")
          }
          isCompact
        />
      </Card>
    );
  } else {
    list = (
      <>
        <Card padded={false}>
          {rows.map((p, i) => (
            <View key={p.id}>
              {i > 0 ? <ListSeparator /> : null}
              <PaymentRow payment={p} dates={dates} onPress={() => viewer.open.receipt(p.id)} />
            </View>
          ))}
        </Card>
        {all.length >= PAYMENT_LIMIT ? (
          <Text variant="footnote" color="muted" className="text-center">
            {t("fees.payments.limit", { count: PAYMENT_LIMIT })}
          </Text>
        ) : null}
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
        {header ? <Reveal index={0}>{header}</Reveal> : null}
        <SegmentedControl
          options={[
            { value: "history", label: t("fees.payments.history") },
            { value: "receipts", label: t("fees.payments.receipts") },
          ]}
          value={mode}
          onChange={setMode}
          accessibilityLabel={t("fees.payments.modeLabel")}
        />
        <Text variant="subhead" color="muted">
          {mode === "receipts" ? t("fees.payments.receiptsBody") : t("fees.payments.historyBody")}
        </Text>
        {mode === "receipts" ? <Banner tone="info" icon={Info} description={t("fees.payments.receiptsHint")} /> : null}
        {mode === "receipts" && invoiceId ? (
          <Card className="flex-row items-center justify-between gap-2 py-2 pl-4 pr-2">
            <Text variant="subhead" color="muted" className="min-w-0 flex-1">
              {t("fees.payments.invoiceFilter", { number: filterInvoiceNumber ?? "" })}
            </Text>
            <Button
              label={t("fees.payments.showAll")}
              icon={X}
              variant="ghost"
              size="sm"
              accessibilityLabel={t("fees.payments.showAllA11y")}
              onPress={() => router.setParams({ invoiceId: undefined })}
            />
          </Card>
        ) : null}
        {list}
      </Screen>
    </AmbientGround>
  );
}
