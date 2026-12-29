/**
 * Invoice detail (web FeeDetailsSheet + the invoice row's Pay / Receipt /
 * Invoice PDF actions), shared by the student Fees tab
 * (`/student/fees/invoice?id=`) and the parent Fees tab
 * (`/parent/fees/invoice?id=`) through a `FeesViewer`.
 *
 * - Status card: number, status pill, balance due (or "Not payable" when
 *   cancelled, with the reason), Pay when the viewer may pay and something
 *   is owed, else the viewer's "why not" note.
 * - Facts: billing period, issued, due, room / bed.
 * - Amount: the invoice's STORED subtotal, discount, tax, late fee, total,
 *   paid, deposit adjustment, refunded and balance (fee-plan components are
 *   staff-only under RLS, so nothing is itemised or recalculated).
 * - Payments made against it (each opens its receipt), notes, Invoice PDF.
 * - Not found (bad id or not this student's), error + retry, skeleton,
 *   pull to refresh.
 * - `autoPay`: start the pay flow once the invoice is loaded and payable
 *   (Parent Home "Pay" → Fees `?pay=1`); never re-fires.
 */
import { useRouter } from "expo-router";
import { CircleAlert, CreditCard, FileDown, SearchX } from "lucide-react-native";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  useInsetSurface,
  AmbientGround,
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListSeparator,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
} from "@/design";
import { usePropertyToday } from "@/lib/property-time";

import { FeeDetailSkeleton, InvoiceStatusPill, PaymentRow, useFeeDates, usePayInvoice, useShareFeeDocument } from "../components";
import {
  RECEIVED_PAYMENT_STATUSES,
  invoiceRoomBed,
  invoiceVisual,
  isOutstanding,
  isUuid,
  type StudentInvoiceRow,
} from "../model";
import { useStudentInvoice, useStudentPayments } from "../queries";
import type { FeesViewer } from "../viewer";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export function InvoiceDetailView({
  viewer,
  invoiceId,
  header,
  autoPay = false,
  onAutoPayHandled,
  isGlassGround = false,
}: {
  viewer: FeesViewer;
  invoiceId: string | null;
  /** Optional strip above the status card (Parent: whose invoice this is). */
  header?: ReactNode;
  autoPay?: boolean;
  onAutoPayHandled?: () => void;
  /** Sit on the ambient Liquid Glass ground (student Fees tab). */
  isGlassGround?: boolean;
}) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const { studentId } = viewer;
  const { tz, today } = usePropertyToday(viewer.propertyId);
  const dates = useFeeDates(tz);
  const invoiceQ = useStudentInvoice(studentId, invoiceId);
  const paymentsQ = useStudentPayments(studentId);
  const { canPay } = viewer;
  const payFlow = usePayInvoice(studentId, {
    payer: viewer.payer,
    prefill: viewer.prefill,
    webFeesUrl: viewer.webFeesUrl,
    documents: viewer.documents,
  });
  const docs = useShareFeeDocument(studentId, viewer.documents);
  const inv = invoiceQ.data ?? null;
  const router = useRouter();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else viewer.open.feesTab();
  };

  const payments = useMemo(
    () => (paymentsQ.data ?? []).filter((p) => p.invoice_id === invoiceId),
    [paymentsQ.data, invoiceId],
  );

  const row: StudentInvoiceRow | null = useMemo(
    () =>
      inv
        ? {
            id: inv.id,
            invoice_number: inv.invoice_number,
            issue_date: inv.issue_date,
            due_date: inv.due_date,
            billing_period_start: inv.billing_period_start,
            billing_period_end: inv.billing_period_end,
            status: inv.status,
            total_paise: inv.total_paise,
            paid_paise: inv.paid_paise,
            balance_paise: inv.balance_paise,
            currency: inv.currency,
          }
        : null,
    [inv],
  );

  // One-shot "pay now" from a link: only once the invoice is known payable and
  // the viewer's pay rules have loaded. Same lock as the Pay button.
  const autoPayDone = useRef(false);
  const { pay } = payFlow;
  useEffect(() => {
    if (!autoPay || autoPayDone.current || viewer.isPayPending || !invoiceQ.isSuccess) return;
    autoPayDone.current = true;
    onAutoPayHandled?.();
    if (row && canPay && isOutstanding(row)) pay(row);
  }, [autoPay, canPay, invoiceQ.isSuccess, onAutoPayHandled, pay, row, viewer.isPayPending]);

  const isNotFound =
    !isUuid(invoiceId) || (!viewer.isStudentLoading && !studentId) || (invoiceQ.isSuccess && !inv);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("fees.detail.notFoundTitle")}
          description={viewer.copy.invoiceNotFound}
          action={{ label: t("fees.detail.backToFees"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (invoiceQ.isError && !inv) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void invoiceQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!inv || !row) {
    body = <FeeDetailSkeleton />;
  } else {
    const v = invoiceVisual(inv, today);
    const isVoid = inv.status === "VOID";
    const outstanding = isOutstanding(inv);
    const balanceClass = isVoid
      ? ""
      : outstanding
        ? v.tone === "danger"
          ? "text-tone-danger"
          : "text-tone-warning"
        : "text-tone-success";
    const roomBed = invoiceRoomBed(inv, t);
    const facts: Array<[string, string]> = [
      [t("fees.detail.period"), dates.period(inv.billing_period_start, inv.billing_period_end)],
      [t("fees.detail.issued"), dates.day(inv.issue_date)],
      [t("fees.detail.due"), dates.day(inv.due_date)],
    ];
    if (roomBed) facts.push([t("fees.detail.roomLabel"), roomBed]);
    const amounts: Array<[string, string]> = [[t("fees.detail.subtotal"), dates.fmt.money(inv.subtotal_paise)]];
    if (inv.discount_paise > 0) amounts.push([t("fees.detail.discount"), `− ${dates.fmt.money(inv.discount_paise)}`]);
    if (inv.tax_paise > 0) amounts.push([t("fees.detail.tax"), dates.fmt.money(inv.tax_paise)]);
    if (inv.late_fee_paise > 0) amounts.push([t("fees.detail.lateFee"), dates.fmt.money(inv.late_fee_paise)]);
    const received = payments.filter((p) => RECEIVED_PAYMENT_STATUSES.includes(p.status));

    body = (
      <>
        {header ? <Reveal index={0}>{header}</Reveal> : null}
        <Reveal index={header ? 1 : 0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-start gap-4">
              <IconWell icon={v.icon} tone={v.tone} size={48} shape="circle" />
              <View className="min-w-0 flex-1 gap-1.5">
                <Text variant="headline" accessibilityRole="header" style={TABULAR}>
                  {inv.invoice_number}
                </Text>
                <InvoiceStatusPill row={inv} today={today} size="md" />
              </View>
            </View>
            <View className="gap-1">
              <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
                {t("fees.detail.balanceDue")}
              </Text>
              <Text
                variant="largeTitle"
                className={cx("tracking-tight", balanceClass)}
                style={TABULAR}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {isVoid ? t("fees.detail.notPayable") : dates.fmt.money(inv.balance_paise)}
              </Text>
              {outstanding && inv.balance_paise < inv.total_paise ? (
                <Text variant="footnote" color="muted" style={TABULAR}>
                  {t("fees.invoice.ofTotal", { amount: dates.fmt.money(inv.total_paise) })}
                </Text>
              ) : null}
            </View>
            {isVoid && inv.void_reason?.trim() ? (
              <Banner tone="neutral" description={t("fees.detail.voidReason", { reason: inv.void_reason.trim() })} />
            ) : null}
            {canPay && outstanding ? (
              <Button
                label={t("fees.pay.ctaAmount", { amount: dates.fmt.money(inv.balance_paise) })}
                icon={CreditCard}
                size="lg"
                isFullWidth
                haptic="impact"
                isLoading={payFlow.payingId === inv.id}
                isDisabled={payFlow.isBusy && payFlow.payingId !== inv.id}
                onPress={() => payFlow.pay(row)}
              />
            ) : null}
            {!canPay && !viewer.isPayPending && outstanding && viewer.payBlockedNote ? (
              <Text variant="footnote" color="muted">
                {viewer.payBlockedNote}
              </Text>
            ) : null}
          </Card>
        </Reveal>

        <Reveal index={header ? 2 : 1}>
          <Card className="p-5">
            <Text variant="headline" className="pb-1">
              {t("fees.detail.factsTitle")}
            </Text>
            {facts.map(([k, val], i) => (
              <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
            ))}
          </Card>
        </Reveal>

        <Reveal index={header ? 3 : 2}>
          <Card className="p-5">
            <Text variant="headline" className="pb-1">
              {t("fees.detail.amountTitle")}
            </Text>
            {amounts.map(([k, val], i) => (
              <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
            ))}
            <KeyValueRow
              valueAlign="right"
              density="compact"
              label={t("fees.detail.total")}
              value={dates.fmt.money(inv.total_paise)}
              isStrong
              hasDivider
            />
            <KeyValueRow
              valueAlign="right"
              density="compact"
              label={t("fees.detail.paid")}
              value={dates.fmt.money(inv.paid_paise)}
              hasDivider
            />
            {inv.deposit_adjusted_paise > 0 ? (
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("fees.detail.depositAdjusted")}
                value={dates.fmt.money(inv.deposit_adjusted_paise)}
                hasDivider
              />
            ) : null}
            {inv.refunded_paise > 0 ? (
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("fees.detail.refunded")}
                value={dates.fmt.money(inv.refunded_paise)}
                hasDivider
              />
            ) : null}
            <View className="mt-1 rounded-xl bg-default px-3" style={[{ borderCurve: "continuous" }, inset.box]}>
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("fees.detail.balanceDue")}
                value={isVoid ? t("fees.detail.notPayable") : dates.fmt.money(inv.balance_paise)}
                isStrong
                valueClassName={balanceClass}
              />
            </View>
          </Card>
        </Reveal>

        <Reveal index={header ? 4 : 3}>
          <View className="gap-2">
            <Text variant="headline" className="px-1">
              {t("fees.detail.paymentsTitle")}
            </Text>
            {paymentsQ.isLoading ? (
              <SkeletonCard lines={2} />
            ) : paymentsQ.isError ? (
              <Banner
                tone="danger"
                icon={CircleAlert}
                title={t("fees.payments.loadError")}
                action={{ label: t("common.retry"), onPress: () => void paymentsQ.refetch() }}
              />
            ) : payments.length === 0 ? (
              <Card>
                <Text variant="subhead" color="muted">
                  {t("fees.detail.noPayments")}
                </Text>
              </Card>
            ) : (
              <Card padded={false}>
                {payments.map((p, i) => (
                  <View key={p.id}>
                    {i > 0 ? <ListSeparator /> : null}
                    <PaymentRow payment={p} dates={dates} onPress={() => viewer.open.receipt(p.id)} />
                  </View>
                ))}
              </Card>
            )}
            {received.length > 1 ? (
              <Button
                label={t("fees.detail.allReceipts", { count: received.length })}
                variant="ghost"
                size="sm"
                className="self-start"
                onPress={() => viewer.open.payments({ mode: "receipts", invoiceId: inv.id })}
              />
            ) : null}
          </View>
        </Reveal>

        {inv.notes?.trim() ? (
          <Card className="gap-1 p-5">
            <Text variant="headline">{t("fees.detail.notes")}</Text>
            <Text variant="subhead" color="muted">
              {inv.notes.trim()}
            </Text>
          </Card>
        ) : null}

        {!isVoid ? (
          <Button
            label={t("fees.documents.shareInvoice")}
            icon={FileDown}
            variant="outline"
            size="lg"
            isFullWidth
            isLoading={docs.busyId === inv.id}
            isDisabled={docs.busyId !== null && docs.busyId !== inv.id}
            onPress={() => docs.shareInvoice(inv.id)}
          />
        ) : null}
      </>
    );
  }

  return (
    <AmbientGround isOn={isGlassGround}>
      <Screen
        className={isGlassGround ? "bg-transparent" : undefined}
        bottomInset="tabs"
        refreshing={invoiceQ.isRefetching}
        onRefresh={() => {
          void invoiceQ.refetch();
          void paymentsQ.refetch();
        }}
        contentClassName="gap-4"
      >
        {body}
      </Screen>
      {payFlow.element}
    </AmbientGround>
  );
}
