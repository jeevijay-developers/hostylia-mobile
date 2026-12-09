/**
 * One invoice (web InvoiceDetailDialog), role-agnostic and read-only:
 *
 * - Status card: number, status (colour + icon + label), balance due (or
 *   "Not payable" when cancelled, with the reason), the resident.
 * - Record payment (B12, admin; "on web" while B12 is not deployed) when the
 *   invoice is payable. The server re-checks permission and balance.
 * - Details, the STORED amount breakdown (nothing is recalculated), payments
 *   against it (each opens the payment), notes.
 * - Share invoice PDF, rendered on the device from RLS-scoped rows (V17).
 * - Issue / edit / void / reissue are web-only (issued invoices are never
 *   edited in place): a "Continue on web" banner where the role may do that.
 * - Not found (bad id, other property), error + retry, skeleton, pull to refresh.
 */
import { useRouter } from "expo-router";
import { ExternalLink, FileDown, IndianRupee, SearchX, UserRound } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
} from "@/design";
import { InvoiceStatusPill, PaymentStatusPill, useFeeDates, useShareFeeDocument } from "@/features/fees/components";
import { invoiceRoomBed, invoiceVisual, isSimulatedProvider, isUuid, paymentModeKey, paymentVisual } from "@/features/fees/model";
import { useStaffToday } from "@/features/staff/shared/today";

import { useFinance } from "../context";
import { isPayableInvoice } from "../model";
import { useInvoiceDetail, type FinanceInvoiceDetail } from "../queries";
import { FinanceErrorState, TABULAR } from "../components/FinanceBits";
import { useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinanceRecordPayment } from "../components/FinanceRecordPayment";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function InvoiceDetailScreen({ invoiceId, onBackFallback }: { invoiceId: string | null; onBackFallback: () => void }) {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <InvoiceDetail key={scope.propertyId} propertyId={scope.propertyId} invoiceId={invoiceId} onBackFallback={onBackFallback} />;
}

function InvoiceDetail({
  propertyId,
  invoiceId,
  onBackFallback,
}: {
  propertyId: string;
  invoiceId: string | null;
  onBackFallback: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { scope, permissions: p } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const validId = isUuid(invoiceId) ? invoiceId : null;
  const q = useInvoiceDetail(scope, validId, p.canViewPayments);
  const detail = q.data ?? null;
  const record = useFinanceRecordPayment();
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else onBackFallback();
  };

  let body: ReactNode;
  if (!p.canViewInvoices || !validId || (q.isSuccess && !detail)) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("fees.detail.notFoundTitle")}
          description={t("finance.invoiceDetail.notFoundBody")}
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
          title={t("fees.detail.loadError")}
          onRetry={() => void q.refetch()}
          where="InvoiceDetailScreen"
        />
      </Card>
    );
  } else if (!detail) {
    body = (
      <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
        <SkeletonCard lines={4} />
      </View>
    );
  } else {
    body = (
      <InvoiceDetailBody
        detail={detail}
        today={day.today}
        dates={dates}
        record={record}
      />
    );
  }

  return (
    <>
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
      {record.sheet}
    </>
  );
}

function InvoiceDetailBody({
  detail,
  today,
  dates,
  record,
}: {
  detail: FinanceInvoiceDetail;
  today: string;
  dates: ReturnType<typeof useFeeDates>;
  record: ReturnType<typeof useFinanceRecordPayment>;
}) {
  const { t } = useTranslation();
  const { permissions: p, nav, web } = useFinance();
  const openWeb = useOpenFinanceWeb();
  const inv = detail.invoice;
  const docs = useShareFeeDocument(inv.student_id, { includeContact: p.canSeeStudentContact });
  const fmt = dates.fmt;
  const v = invoiceVisual(inv, today);
  const isVoid = inv.status === "VOID";
  const owed = !isVoid && inv.balance_paise > 0;
  const balanceClass = isVoid ? "" : owed ? (v.tone === "danger" ? "text-tone-danger" : "text-tone-warning") : "text-tone-success";
  const name = inv.students?.full_name ?? t("finance.unknownResident");
  const roomBed = invoiceRoomBed(inv, t);
  const payable = isPayableInvoice(inv);

  const facts: Array<[string, string]> = [
    [t("finance.fields.resident"), name],
  ];
  if (inv.students?.admission_number) facts.push([t("finance.fields.admission"), inv.students.admission_number]);
  facts.push(
    [t("finance.fields.plan"), inv.fee_plans?.name ?? t("finance.invoices.oneOff")],
    [t("fees.detail.period"), dates.period(inv.billing_period_start, inv.billing_period_end)],
    [t("fees.detail.issued"), dates.day(inv.issue_date)],
    [t("fees.detail.due"), dates.day(inv.due_date)],
  );
  if (roomBed) facts.push([t("fees.detail.roomLabel"), roomBed]);
  if (inv.gst_invoice) facts.push([t("finance.fields.gst"), t("finance.fields.gstYes")]);

  const amounts: Array<[string, string]> = [[t("fees.detail.subtotal"), fmt.money(inv.subtotal_paise)]];
  if (inv.discount_paise > 0) amounts.push([t("fees.detail.discount"), `− ${fmt.money(inv.discount_paise)}`]);
  if (inv.tax_paise > 0) amounts.push([t("fees.detail.tax"), fmt.money(inv.tax_paise)]);
  if (inv.late_fee_paise > 0) amounts.push([t("fees.detail.lateFee"), fmt.money(inv.late_fee_paise)]);

  const openStudent = nav.toStudent;

  return (
    <>
      <Reveal index={0}>
        <Card className="gap-4 p-5">
          <View className="flex-row items-start gap-4">
            <IconWell icon={v.icon} tone={v.tone} size={48} shape="circle" />
            <View className="min-w-0 flex-1 gap-1.5">
              <Text variant="headline" accessibilityRole="header" style={TABULAR}>
                {inv.invoice_number}
              </Text>
              <Text variant="subhead" color="muted" numberOfLines={1}>
                {name}
              </Text>
              <InvoiceStatusPill row={inv} today={today} size="md" />
            </View>
          </View>
          <View className="gap-1">
            <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
              {t("fees.detail.balanceDue")}
            </Text>
            <Text variant="largeTitle" className={cx("tracking-tight", balanceClass)} style={TABULAR} numberOfLines={1} adjustsFontSizeToFit>
              {isVoid ? t("fees.detail.notPayable") : fmt.money(inv.balance_paise)}
            </Text>
            {owed && inv.balance_paise < inv.total_paise ? (
              <Text variant="footnote" color="muted" style={TABULAR}>
                {t("fees.invoice.ofTotal", { amount: fmt.money(inv.total_paise) })}
              </Text>
            ) : null}
          </View>
          {isVoid && inv.void_reason?.trim() ? (
            <Banner tone="neutral" description={t("fees.detail.voidReason", { reason: inv.void_reason.trim() })} />
          ) : null}
          {payable && (record.mode === "app" || record.mode === "web") ? (
            <Button
              label={
                record.mode === "app"
                  ? t("finance.record.ctaAmount", { amount: fmt.money(inv.balance_paise) })
                  : t("finance.record.ctaWeb")
              }
              icon={record.mode === "app" ? IndianRupee : ExternalLink}
              size="lg"
              variant={record.mode === "app" ? "primary" : "secondary"}
              isFullWidth
              accessibilityHint={record.mode === "app" ? t("finance.record.invoiceHint") : t("finance.record.ctaWebHint")}
              onPress={() =>
                record.open({
                  studentId: inv.student_id,
                  studentName: name,
                  invoice: inv,
                })
              }
            />
          ) : null}
          {openStudent ? (
            <Button
              label={t("finance.openStudent")}
              icon={UserRound}
              variant="secondary"
              isFullWidth
              onPress={() => openStudent({ id: inv.student_id, name })}
            />
          ) : null}
        </Card>
      </Reveal>

      <Reveal index={1}>
        <Card className="p-5">
          <Text variant="headline" className="pb-1" accessibilityRole="header">
            {t("fees.detail.factsTitle")}
          </Text>
          {facts.map(([k, val], i) => (
            <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
          ))}
        </Card>
      </Reveal>

      <Reveal index={2}>
        <Card className="p-5">
          <Text variant="headline" className="pb-1" accessibilityRole="header">
            {t("fees.detail.amountTitle")}
          </Text>
          {amounts.map(([k, val], i) => (
            <KeyValueRow valueAlign="right" density="compact" key={k} label={k} value={val} hasDivider={i > 0} />
          ))}
          <KeyValueRow valueAlign="right" density="compact" label={t("fees.detail.total")} value={fmt.money(inv.total_paise)} isStrong hasDivider />
          <KeyValueRow valueAlign="right" density="compact" label={t("fees.detail.paid")} value={fmt.money(inv.paid_paise)} hasDivider />
          {inv.deposit_adjusted_paise > 0 ? (
            <KeyValueRow
              valueAlign="right"
              density="compact"
              label={t("fees.detail.depositAdjusted")}
              value={fmt.money(inv.deposit_adjusted_paise)}
              hasDivider
            />
          ) : null}
          {inv.refunded_paise > 0 ? (
            <KeyValueRow valueAlign="right" density="compact" label={t("fees.detail.refunded")} value={fmt.money(inv.refunded_paise)} hasDivider />
          ) : null}
          <View className="mt-1 rounded-xl bg-default px-3" style={{ borderCurve: "continuous" }}>
            <KeyValueRow
              valueAlign="right"
              density="compact"
              label={t("fees.detail.balanceDue")}
              value={isVoid ? t("fees.detail.notPayable") : fmt.money(inv.balance_paise)}
              isStrong
              valueClassName={balanceClass}
            />
          </View>
        </Card>
      </Reveal>

      {p.canViewPayments ? (
        <Reveal index={3}>
          <View className="gap-2">
            <Text variant="headline" className="px-1" accessibilityRole="header">
              {t("fees.detail.paymentsTitle")}
            </Text>
            {detail.payments.length === 0 ? (
              <Card>
                <Text variant="subhead" color="muted">
                  {t("fees.detail.noPayments")}
                </Text>
              </Card>
            ) : (
              <Card padded={false}>
                {detail.payments.map((pay, i) => {
                  const pv = paymentVisual(pay.status);
                  const isTest = isSimulatedProvider(pay.provider);
                  const amount = fmt.money(pay.amount_paise);
                  return (
                    <View key={pay.id}>
                      {i > 0 ? <ListSeparator isInset /> : null}
                      <ListRow
                        title={amount}
                        subtitle={[pay.payment_number || "—", t(paymentModeKey(pay.mode))].join(" · ")}
                        meta={[fmt.dateTime(pay.paid_at ?? pay.created_at), isTest ? t("fees.payments.testShort") : null]
                          .filter(Boolean)
                          .join(" · ")}
                        leading={<IconWell icon={pv.icon} tone={isTest ? "warning" : pv.tone} size={40} shape="circle" />}
                        trailing={<PaymentStatusPill status={pay.status} />}
                        trailingAccessibilityLabel={t(pv.labelKey)}
                        onPress={() => nav.toPayment(pay.id)}
                        accessibilityHint={t("finance.payments.openHint")}
                      />
                    </View>
                  );
                })}
              </Card>
            )}
          </View>
        </Reveal>
      ) : null}

      {inv.notes?.trim() ? (
        <Card className="gap-1 p-5">
          <Text variant="headline" accessibilityRole="header">
            {t("fees.detail.notes")}
          </Text>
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

      {p.canManageOnWeb ? (
        <Banner
          tone="neutral"
          icon={ExternalLink}
          description={t("finance.invoiceDetail.manageOnWeb")}
          action={{ label: t("shell.continueOnWeb"), onPress: () => openWeb(web.invoices) }}
        />
      ) : null}
    </>
  );
}
