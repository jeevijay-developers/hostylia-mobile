/**
 * Student fees UI pieces shared by the Fees tab, invoice, payments, receipt
 * and refund screens.
 *
 * - `usePayInvoice`: the whole pay flow (order → native checkout or the
 *   fallback → webhook confirmation), rendered by `payFlow.element`.
 *   Parameterised by the payer: the student for themself, or a linked
 *   guardian (Parent Fees, B17) for the selected child.
 * - `useShareFeeDocument`: on-device receipt / invoice PDFs (expo-print).
 * - Pills (colour + icon + label), rows and the refund request sheet.
 */
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CreditCard,
  ExternalLink,
  FileText,
  FlaskConical,
  Globe,
  Hourglass,
  IndianRupee,
  ReceiptText,
  RefreshCw,
  Send,
  Smartphone,
  Undo2,
  Wallet,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import Animated from "react-native-reanimated";

import {
  Eyebrow,
  Banner,
  Button,
  Card,
  ChoiceChip,
  cx,
  EmptyState,
  enterFromBelow,
  haptics,
  IconWell,
  layoutTransition,
  ListRow,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SheetScrollView,
  Skeleton,
  SkeletonCard,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { notePushPrimingMoment, useHoldPushPriming } from "@/features/push/priming";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { useFormatters, type Formatters } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { isKycQueryKey } from "@/lib/student-queries";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import {
  PayError,
  createRazorpayOrder,
  hasNativeRazorpay,
  isProductionBuild,
  openNativeCheckout,
  type CheckoutOutcome,
  type RazorpayOrder,
} from "./checkout";
import { FeeDocumentError, shareInvoicePdf, shareReceiptPdf, type FeeDocumentOptions } from "./documents";
import { isFeesQueryKey } from "./keys";
import {
  FEE_FILTERS,
  REFUND_REASON_MAX,
  REFUND_REASON_MIN,
  TEST_PAYMENT_ICON,
  invoiceVisual,
  invoiceYear,
  invoiceYears,
  matchesFilter,
  type FeeFilter,
  isOutstanding,
  isSimulatedProvider,
  paiseToInput,
  parseRupeesToPaise,
  paymentModeKey,
  paymentVisual,
  refundVisual,
  refundableBalance,
  type StudentInvoiceRow,
  type StudentRefundRow,
} from "./model";
import {
  RefundRequestError,
  usePaymentConfirmation,
  useRefundablePayments,
  useRequestRefund,
  type RefundablePayment,
  type StudentPaymentRow,
} from "./queries";
import { WebCheckoutModal, type CheckoutPrefill } from "./WebCheckoutModal";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** Web student fees page: where to pay when the app cannot. */
export const WEB_FEES_URL = `${WEB_APP_ORIGIN}/student/fees`;
/** Web parent payments page (same fallback for a guardian payer). */
export const WEB_PARENT_FEES_URL = `${WEB_APP_ORIGIN}/parent/payments`;
export const WEB_REFUNDS_URL = `${WEB_APP_ORIGIN}/student/refunds`;

// ─── Dates ──────────────────────────────────────────────────────────────────

/**
 * Calendar dates ("YYYY-MM-DD": due date, billing period) read as that day,
 * and instants on the property's clock, in the app language.
 */
export function useFeeDates(tz: string | null | undefined) {
  const fmt = useFormatters(tz);
  return useMemo(() => {
    const day = (value: string | null | undefined) =>
      value ? formatInProperty(value, tz, { day: "numeric", month: "short", year: "numeric" }, fmt.locale) || "—" : "—";
    const period = (start: string | null | undefined, end: string | null | undefined) => {
      if (!start || !end) return "—";
      return `${formatInProperty(start, tz, { day: "numeric", month: "short" }, fmt.locale)} – ${day(end)}`;
    };
    return { fmt, day, period };
  }, [fmt, tz]);
}

// ─── Pills ──────────────────────────────────────────────────────────────────

export function InvoiceStatusPill({
  row,
  today,
  size = "sm",
}: {
  row: Pick<StudentInvoiceRow, "status" | "balance_paise" | "due_date">;
  today: string;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation();
  const v = invoiceVisual(row, today);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function PaymentStatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = paymentVisual(status);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function RefundStatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = refundVisual(status);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function TestPaymentPill() {
  const { t } = useTranslation();
  return <TonePill tone="warning" icon={TEST_PAYMENT_ICON} label={t("fees.payments.testPill")} />;
}

// ─── Summary ────────────────────────────────────────────────────────────────

export function FeesHero({
  totalDuePaise,
  overdueCount,
  pendingCount,
  fmt,
  title,
  footer,
}: {
  totalDuePaise: number;
  overdueCount: number;
  pendingCount: number;
  fmt: Formatters;
  /** Overrides "Total due" (Parent: "Aarav's fees due"). */
  title?: string;
  /** Extra line under the pill (Parent: next due date). */
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  const amount = fmt.money(totalDuePaise);
  let pill;
  if (overdueCount > 0) {
    pill = <TonePill tone="danger" icon={CircleAlert} size="md" label={t("fees.hero.overdue", { count: overdueCount })} />;
  } else if (totalDuePaise > 0) {
    pill = <TonePill tone="info" icon={CalendarClock} size="md" label={t("fees.hero.pending", { count: pendingCount })} />;
  } else {
    pill = <TonePill tone="success" icon={CircleCheck} size="md" label={t("fees.hero.allPaid")} />;
  }
  return (
    <Card className="gap-3 p-5">
      <Eyebrow>{title ?? t("fees.hero.totalDue")}</Eyebrow>
      <Text
        variant="largeTitle"
        className="tracking-tight"
        style={TABULAR}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLabel={t("fees.hero.a11yTotal", { amount })}
      >
        {amount}
      </Text>
      {pill}
      {footer}
    </Card>
  );
}

export function QuickAction({
  icon,
  label,
  onPress,
  isDisabled,
  accessibilityHint,
}: {
  icon: typeof Wallet;
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  accessibilityHint?: string;
}) {
  return (
    <Card
      onPress={onPress}
      isDisabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!isDisabled }}
      className={cx("min-h-24 flex-1 items-start justify-between gap-3 p-3.5", isDisabled && "opacity-50")}
    >
      <IconWell icon={icon} tone="brand" size={36} />
      <Text variant="subhead" className="font-semibold" numberOfLines={2}>
        {label}
      </Text>
    </Card>
  );
}

// ─── Invoice card ───────────────────────────────────────────────────────────

export function InvoiceCard({
  invoice,
  today,
  dates,
  canPay,
  isPayLocked,
  isPaying,
  onPay,
  onOpen,
}: {
  invoice: StudentInvoiceRow;
  today: string;
  dates: ReturnType<typeof useFeeDates>;
  canPay: boolean;
  isPayLocked: boolean;
  isPaying: boolean;
  onPay: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const v = invoiceVisual(invoice, today);
  const outstanding = isOutstanding(invoice);
  const amount = outstanding ? invoice.balance_paise : invoice.total_paise;
  const isPartial = outstanding && invoice.balance_paise < invoice.total_paise;
  const isVoid = invoice.status === "VOID";
  const amountText = dates.fmt.money(amount);
  const label = t("fees.invoice.a11y", {
    number: invoice.invoice_number,
    status: t(v.labelKey),
    amount: amountText,
    date: dates.day(invoice.due_date),
  });
  return (
    <Card padded={false}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t("fees.invoice.openHint")}
        className="flex-row items-start gap-3 p-4"
        style={{ minHeight: 44 }}
      >
        <IconWell icon={FileText} tone={v.tone} size={40} shape="circle" />
        <View className="min-w-0 flex-1 gap-1.5">
          <View className="flex-row items-start justify-between gap-2">
            <Text variant="headline" className="min-w-0 flex-1" style={TABULAR}>
              {invoice.invoice_number}
            </Text>
            <InvoiceStatusPill row={invoice} today={today} />
          </View>
          <View className="flex-row flex-wrap items-end justify-between gap-x-3 gap-y-1">
            <Text variant="footnote" color="muted">
              {t("fees.invoice.dueBy", { date: dates.day(invoice.due_date) })}
            </Text>
            <View className="ml-auto items-end">
              <Text
                variant="title3"
                className={cx("font-bold", isVoid && "line-through")}
                color={isVoid ? "muted" : "default"}
                style={TABULAR}
              >
                {amountText}
              </Text>
              {isPartial ? (
                <Text variant="caption1" color="muted" style={TABULAR}>
                  {t("fees.invoice.ofTotal", { amount: dates.fmt.money(invoice.total_paise) })}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
      {canPay && outstanding ? (
        <View className="border-t border-border px-4 py-3">
          <Button
            label={t("fees.pay.cta")}
            icon={CreditCard}
            size="md"
            isFullWidth
            isLoading={isPaying}
            isDisabled={isPayLocked && !isPaying}
            haptic="impact"
            accessibilityLabel={t("fees.pay.a11y", { amount: dates.fmt.money(invoice.balance_paise), number: invoice.invoice_number })}
            onPress={onPay}
          />
        </View>
      ) : null}
    </Card>
  );
}

// ─── Fees overview pieces (student Fees tab and Parent Fees tab) ──────────

/** Hero + actions + invoice cards placeholder (no spinner flash). */
export function FeesSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <Card className="gap-3 p-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-10 w-44 rounded-lg" />
        <Skeleton className="h-6 w-36 rounded-full" />
      </Card>
      <View className="flex-row gap-3">
        <Skeleton className="h-24 flex-1 rounded-card" />
        <Skeleton className="h-24 flex-1 rounded-card" />
      </View>
      <SkeletonCard lines={2} />
      <SkeletonCard lines={2} />
      <SkeletonCard lines={2} />
    </View>
  );
}

/** Invoice / receipt detail placeholder (status card, facts, amounts). */
export function FeeDetailSkeleton({ cards = 3 }: { cards?: 2 | 3 }) {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={3} />
      <SkeletonCard lines={cards === 3 ? 4 : 5} />
      {cards === 3 ? <SkeletonCard lines={6} /> : null}
    </View>
  );
}

/** "Next due" strip: the earliest still-owed invoice due today or later. */
export function NextDueCard({
  invoice,
  dates,
  onPress,
}: {
  invoice: StudentInvoiceRow;
  dates: ReturnType<typeof useFeeDates>;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const brand = useCSSColor("primary");
  return (
    <Card
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("fees.nextDue.a11y", {
        amount: dates.fmt.money(invoice.balance_paise),
        date: dates.day(invoice.due_date),
        number: invoice.invoice_number,
      })}
      className="flex-row items-center gap-3"
    >
      <IconWell icon={CalendarDays} tone="brand" size={40} shape="circle" />
      <View className="min-w-0 flex-1">
        <Text variant="footnote" color="muted">
          {t("fees.nextDue.title")}
        </Text>
        <Text variant="headline" numberOfLines={2} style={TABULAR}>
          {t("fees.nextDue.line", {
            amount: dates.fmt.money(invoice.balance_paise),
            date: dates.day(invoice.due_date),
          })}
        </Text>
      </View>
      <ChevronRight size={20} color={brand} />
    </Card>
  );
}

const ALL_YEARS = "all";

/**
 * The Invoices section: native segmented status filter (All / Paid / Pending
 * / Overdue, web buckets, with counts), a billing-year filter when invoices
 * span more than one year, and the invoice cards (Pay on each when the
 * viewer may pay and something is owed). Shared by the student and parent
 * Fees tabs; filters are local view state.
 */
export function InvoiceBrowser({
  rows,
  today,
  dates,
  canPay,
  payFlow,
  onOpen,
  emptyBody,
}: {
  rows: readonly StudentInvoiceRow[];
  today: string;
  dates: ReturnType<typeof useFeeDates>;
  canPay: boolean;
  payFlow: PayInvoiceFlow;
  onOpen: (invoiceId: string) => void;
  /** "No invoices yet" body in the viewer's voice. */
  emptyBody: string;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<FeeFilter>("all");
  const [year, setYear] = useState<string>(ALL_YEARS);
  const years = useMemo(() => invoiceYears(rows), [rows]);
  const inYear = useMemo(() => (year === ALL_YEARS ? rows : rows.filter((r) => invoiceYear(r) === year)), [rows, year]);
  const visible = useMemo(() => inYear.filter((r) => matchesFilter(r, filter, today)), [inYear, filter, today]);
  const filterOptions = FEE_FILTERS.map((f) => ({
    value: f,
    label: `${t(`fees.filters.${f}`)} ${inYear.filter((r) => matchesFilter(r, f, today)).length}`,
  }));

  return (
    <>
      <SectionHeader title={t("fees.invoices.title")} />
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={FileText} title={t("fees.invoices.emptyTitle")} description={emptyBody} isCompact />
        </Card>
      ) : (
        <>
          <SegmentedControl
            options={filterOptions}
            value={filter}
            onChange={setFilter}
            accessibilityLabel={t("fees.filters.label")}
          />
          {years.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("fees.filters.yearLabel")}>
                <ChoiceChip
                  label={t("fees.filters.allYears")}
                  isSelected={year === ALL_YEARS}
                  onPress={() => setYear(ALL_YEARS)}
                />
                {years.map((y) => (
                  <ChoiceChip key={y} label={y} isSelected={year === y} onPress={() => setYear(y)} />
                ))}
              </View>
            </ScrollView>
          ) : null}
          {visible.length === 0 ? (
            <Card>
              <EmptyState icon={FileText} title={t(`fees.invoices.emptyFilter.${filter}`)} isCompact />
            </Card>
          ) : (
            <View className="gap-3">
              {visible.map((invoice, index) => (
                <Animated.View
                  key={invoice.id}
                  entering={enterFromBelow(Math.min(index, 6))}
                  layout={layoutTransition}
                >
                  <InvoiceCard
                    invoice={invoice}
                    today={today}
                    dates={dates}
                    canPay={canPay}
                    isPayLocked={payFlow.isBusy}
                    isPaying={payFlow.payingId === invoice.id}
                    onPay={() => payFlow.pay(invoice)}
                    onOpen={() => onOpen(invoice.id)}
                  />
                </Animated.View>
              ))}
            </View>
          )}
        </>
      )}
    </>
  );
}

// ─── Payment row ────────────────────────────────────────────────────────────

export function PaymentRow({
  payment,
  dates,
  onPress,
}: {
  payment: StudentPaymentRow;
  dates: ReturnType<typeof useFeeDates>;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const v = paymentVisual(payment.status);
  const when = payment.paid_at ?? payment.created_at;
  const isTest = isSimulatedProvider(payment.provider);
  const meta = [
    t("fees.payments.number", { number: payment.payment_number }),
    payment.invoices?.invoice_number ? t("fees.payments.invoice", { number: payment.invoices.invoice_number }) : null,
    isTest ? t("fees.payments.testShort") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <ListRow
      title={dates.fmt.money(payment.amount_paise)}
      subtitle={`${dates.fmt.date(when)} · ${t(paymentModeKey(payment.mode))}`}
      meta={meta}
      leading={<IconWell icon={isTest ? FlaskConical : Wallet} tone={isTest ? "warning" : v.tone} size={40} shape="circle" />}
      trailing={<PaymentStatusPill status={payment.status} />}
      trailingAccessibilityLabel={t(v.labelKey)}
      onPress={onPress}
    />
  );
}

// ─── Refund row ─────────────────────────────────────────────────────────────

export function RefundRow({
  refund,
  fmt,
  onPress,
}: {
  refund: StudentRefundRow;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const v = refundVisual(refund.status);
  return (
    <ListRow
      title={fmt.money(refund.amount_paise)}
      subtitle={refund.refund_number || t("fees.refunds.numberPending")}
      meta={t("fees.refunds.requestedOn", { date: fmt.date(refund.initiated_at) })}
      leading={<IconWell icon={Undo2} tone={v.tone} size={40} shape="circle" />}
      trailing={<RefundStatusPill status={refund.status} />}
      trailingAccessibilityLabel={t(v.labelKey)}
      onPress={onPress}
    />
  );
}

// ─── Documents ──────────────────────────────────────────────────────────────

/**
 * One PDF at a time (web useDownloader); errors become a toast. `options`
 * (FeeDocumentOptions): the accountant's PDFs leave out the resident's
 * contact details (V2-PLAN S3).
 */
export function useShareFeeDocument(studentId: string | null | undefined, options: FeeDocumentOptions = {}) {
  const includeContact = options.includeContact ?? true;
  const residentName = options.residentName;
  const { t } = useTranslation();
  const notify = useNotify();
  const [busyId, setBusyId] = useState<string | null>(null);
  const run = async (id: string, kind: "receipt" | "invoice") => {
    if (busyId || !studentId) return;
    setBusyId(id);
    try {
      if (kind === "receipt") await shareReceiptPdf(id, studentId, { includeContact, residentName });
      else await shareInvoicePdf(id, studentId, { includeContact, residentName });
    } catch (e) {
      const code = e instanceof FeeDocumentError ? e.code : "load";
      notify.error(
        t(kind === "receipt" ? "fees.documents.receiptFailed" : "fees.documents.invoiceFailed"),
        t(`fees.documents.errors.${code}`),
      );
    } finally {
      setBusyId(null);
    }
  };
  return {
    busyId,
    shareReceipt: (paymentId: string) => void run(paymentId, "receipt"),
    shareInvoice: (invoiceId: string) => void run(invoiceId, "invoice"),
  };
}

// ─── Pay flow ───────────────────────────────────────────────────────────────

type PendingConfirm = { paymentOrderId: string; invoiceId: string; amountPaise: number };
type Simulated = { amountPaise: number; paymentNumber: string | null };

/** Who is paying: the student for themself, or a linked guardian for the child. */
export type FeesPayer = "student" | "guardian";

export interface PayInvoiceOptions {
  payer: FeesPayer;
  /** Checkout prefill: the PAYER's own details (never the child's for a guardian). */
  prefill?: CheckoutPrefill;
  /** Where "Pay on the website" goes when the native SDK is missing. */
  webFeesUrl: string;
  /** Receipt PDF options for the confirmation sheet's Share receipt. */
  documents?: FeeDocumentOptions;
}

/**
 * Translated text for a refused order. A guardian's 403 is the B17 case (a
 * guardian row in another tenant, a turned-off link, or `can_pay_fees` off):
 * contract §5.2 copy, "not available for this child yet".
 */
function payErrorText(code: PayError["code"], payer: FeesPayer, t: (key: string) => string): string {
  if (payer === "guardian" && (code === "forbidden" || code === "kyc")) return t("parentFees.errors.forbidden");
  return t(`fees.pay.errors.${code}`);
}

/**
 * Paying one invoice, end to end (web StudentFeesScreen `pay` + razorpay.ts,
 * web ParentPaymentsScreen for the guardian payer):
 * 1. Native SDK present → create the order, open checkout. Absent (Expo Go,
 *    an old build) → explain, offer the website or the in-app web checkout.
 * 2. Checkout says "paid" → the confirmation sheet waits for the WEBHOOK row
 *    (never marks paid itself). Cancel / failure → toast + re-read fees now
 *    and twice more (a UPI app may still complete it).
 * 3. Simulation mode → test sheet in test builds, a warning in production.
 * Only one order at a time: every Pay button locks while one is created.
 * `razorpay-create-order` decides who may pay (student: self + KYC; guardian:
 * live link with `can_pay_fees`, B17); the client never records money.
 */
export function usePayInvoice(studentId: string | null | undefined, options: PayInvoiceOptions) {
  const { t } = useTranslation();
  const notify = useNotify();
  const openWebPage = useOpenWebPage();
  const qc = useQueryClient();
  const primary = useCSSColor("primary");
  const { payer, prefill, webFeesUrl, documents } = options;
  const [payingId, setPayingId] = useState<string | null>(null);
  const [unavailableFor, setUnavailableFor] = useState<StudentInvoiceRow | null>(null);
  const [webCheckout, setWebCheckout] = useState<{ order: RazorpayOrder; invoiceId: string; invoiceNumber: string } | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [simulated, setSimulated] = useState<Simulated | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const payingRef = useRef(false);
  // The notification priming sheet never slides up during checkout or its confirmation.
  useHoldPushPriming(!!payingId || !!unavailableFor || !!webCheckout || !!confirm || !!simulated);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const refreshFees = () => void qc.invalidateQueries({ predicate: (q) => isFeesQueryKey(q.queryKey) });
  const refreshSoon = () => {
    timers.current.forEach(clearTimeout);
    refreshFees();
    timers.current = [4_000, 12_000].map((ms) => setTimeout(refreshFees, ms));
  };

  const onOutcome = (order: RazorpayOrder, invoiceId: string, outcome: CheckoutOutcome) => {
    if (outcome.kind === "submitted") {
      haptics.impact();
      setConfirm({ paymentOrderId: order.payment_order_id, invoiceId, amountPaise: order.amount_paise });
      return;
    }
    refreshSoon();
    if (outcome.kind === "cancelled") {
      notify.show({ variant: "default", label: t("fees.pay.cancelled"), description: t("fees.pay.cancelledBody") });
    } else {
      notify.error(t("fees.pay.failed"), [outcome.message, t("fees.pay.failureHint")].filter(Boolean).join("\n"));
    }
  };

  const handleError = (e: unknown) => {
    if (e instanceof PayError) {
      if (e.code === "kyc") void qc.invalidateQueries({ predicate: (q) => isKycQueryKey(q.queryKey) });
      if (e.code === "paid" || e.code === "notFound") refreshFees();
      notify.error(t("fees.pay.notStarted"), payErrorText(e.code, payer, t));
      return;
    }
    notify.error(t("fees.pay.notStarted"), t("fees.pay.failureHint"));
  };

  const start = async (invoice: StudentInvoiceRow, mode: "native" | "web") => {
    // Synchronous lock: `payingId` state is stale until the next render, so two
    // taps in one frame would otherwise create two orders / open checkout twice.
    if (payingRef.current) return;
    payingRef.current = true;
    setPayingId(invoice.id);
    try {
      const res = await createRazorpayOrder(invoice.id);
      if (res.kind === "simulated") {
        refreshFees();
        setSimulated({ amountPaise: res.amountPaise, paymentNumber: res.paymentNumber });
        return;
      }
      if (mode === "web") {
        setWebCheckout({ order: res.order, invoiceId: invoice.id, invoiceNumber: invoice.invoice_number });
        return;
      }
      const outcome = await openNativeCheckout(res.order, {
        description: t("fees.pay.checkoutDescription", { number: invoice.invoice_number }),
        themeColor: primary,
        prefill,
      });
      onOutcome(res.order, invoice.id, outcome);
    } catch (e) {
      handleError(e);
    } finally {
      payingRef.current = false;
      setPayingId(null);
    }
  };

  const pay = (invoice: StudentInvoiceRow) => {
    if (payingRef.current || payingId || confirm) return;
    if (!hasNativeRazorpay()) {
      setUnavailableFor(invoice);
      return;
    }
    void start(invoice, "native");
  };

  const element = (
    <>
      <PayUnavailableSheet
        invoice={unavailableFor}
        isBusy={!!payingId}
        onClose={() => setUnavailableFor(null)}
        onUseInApp={(invoice) => {
          setUnavailableFor(null);
          void start(invoice, "web");
        }}
        onOpenWebsite={() => {
          setUnavailableFor(null);
          openWebPage(webFeesUrl, refreshSoon);
        }}
      />
      <WebCheckoutModal
        order={webCheckout?.order ?? null}
        description={t("fees.pay.checkoutDescription", { number: webCheckout?.invoiceNumber ?? "" })}
        prefill={prefill}
        onFinish={(outcome) => {
          const current = webCheckout;
          setWebCheckout(null);
          if (current) onOutcome(current.order, current.invoiceId, outcome);
        }}
      />
      <PaymentConfirmSheet
        studentId={studentId}
        pending={confirm}
        documents={documents}
        onClose={() => setConfirm(null)}
      />
      <SimulatedPaymentSheet result={simulated} onClose={() => setSimulated(null)} />
    </>
  );

  return { pay, payingId, isBusy: !!payingId || !!confirm, element };
}

export type PayInvoiceFlow = ReturnType<typeof usePayInvoice>;

function PayUnavailableSheet({
  invoice,
  isBusy,
  onClose,
  onUseInApp,
  onOpenWebsite,
}: {
  invoice: StudentInvoiceRow | null;
  isBusy: boolean;
  onClose: () => void;
  onUseInApp: (invoice: StudentInvoiceRow) => void;
  onOpenWebsite: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      isOpen={!!invoice}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("fees.pay.unavailableTitle")}
      description={t("fees.pay.unavailableBody")}
    >
      <View className="gap-2">
        <Button
          label={t("fees.pay.openWebsite")}
          icon={Globe}
          size="lg"
          isFullWidth
          onPress={onOpenWebsite}
          accessibilityHint={t("fees.pay.openWebsiteHint")}
        />
        <Button
          label={t("fees.pay.useWebCheckout")}
          icon={Smartphone}
          variant="outline"
          size="lg"
          isFullWidth
          isLoading={isBusy}
          onPress={() => {
            if (invoice) onUseInApp(invoice);
          }}
        />
        <Text variant="footnote" color="muted" className="text-center">
          {t("fees.pay.webhookNote")}
        </Text>
      </View>
    </Sheet>
  );
}

/** Waits for the signed webhook; never claims "paid" on the checkout callback. */
function PaymentConfirmSheet({
  studentId,
  pending,
  documents,
  onClose,
}: {
  studentId: string | null | undefined;
  pending: PendingConfirm | null;
  documents?: FeeDocumentOptions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const primary = useCSSColor("primary");
  const docs = useShareFeeDocument(studentId, documents);
  const { state, checkAgain } = usePaymentConfirmation(
    studentId,
    pending ? { paymentOrderId: pending.paymentOrderId, invoiceId: pending.invoiceId } : null,
  );
  const announced = useRef<string | null>(null);

  useEffect(() => {
    if (state.kind === "confirmed" && announced.current !== state.payment.id) {
      announced.current = state.payment.id;
      haptics.success();
      // A meaningful moment to offer receipt / reminder alerts, shown once this sheet closes.
      notePushPrimingMoment("payment");
    }
  }, [state]);

  let icon = <ActivityIndicator color={primary} size="large" accessibilityLabel={t("fees.confirm.waiting")} />;
  let title = t("fees.confirm.title");
  let body = t("fees.confirm.body");
  let actions = (
    <Button label={t("fees.confirm.close")} variant="ghost" size="lg" isFullWidth onPress={onClose} />
  );
  if (state.kind === "confirmed") {
    icon = <IconWell icon={CircleCheck} tone="success" size={56} shape="circle" />;
    title = t("fees.confirm.doneTitle");
    body = t("fees.confirm.doneBody", { number: state.payment.payment_number });
    actions = (
      <View className="gap-2">
        <Button
          label={t("fees.documents.shareReceipt")}
          icon={ReceiptText}
          size="lg"
          isFullWidth
          isLoading={docs.busyId === state.payment.id}
          onPress={() => docs.shareReceipt(state.payment.id)}
        />
        <Button label={t("common.done")} variant="ghost" size="lg" isFullWidth onPress={onClose} />
      </View>
    );
  } else if (state.kind === "timeout") {
    icon = <IconWell icon={Hourglass} tone="warning" size={56} shape="circle" />;
    title = t("fees.confirm.slowTitle");
    body = t("fees.confirm.slowBody");
    actions = (
      <View className="gap-2">
        <Button label={t("fees.confirm.checkAgain")} icon={RefreshCw} size="lg" isFullWidth onPress={checkAgain} />
        <Button label={t("fees.confirm.close")} variant="ghost" size="lg" isFullWidth onPress={onClose} />
      </View>
    );
  }

  const amount = state.kind === "confirmed" ? state.payment.amount_paise : (pending?.amountPaise ?? 0);
  return (
    <Sheet
      isOpen={!!pending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
    >
      <View className="items-center gap-3 pb-2" accessibilityLiveRegion="polite">
        {icon}
        <Text variant="title1" className="font-bold" style={TABULAR}>
          {fmt.money(amount)}
        </Text>
        <Text variant="subhead" color="muted" className="text-center">
          {body}
        </Text>
      </View>
      {actions}
    </Sheet>
  );
}

/**
 * Simulation mode (D11). Test builds: the web "SIMULATED — no real money
 * moved" dialog. Production builds: never a success, a warning that says what
 * actually happened (REL-1): the invoice was recorded as paid by a TEST
 * payment, no money moved, contact the office. Simulation mode must be off in
 * production, and `razorpay-create-order` refuses it outright with live keys
 * (409, mapped to "unavailable" in checkout.ts).
 */
function SimulatedPaymentSheet({ result, onClose }: { result: Simulated | null; onClose: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  useEffect(() => {
    if (result) haptics.warning();
  }, [result]);
  return (
    <Sheet
      isOpen={!!result}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isProductionBuild ? t("fees.simulated.prodTitle") : t("fees.simulated.title")}
    >
      <View className="items-center gap-3 pb-2">
        <IconWell icon={FlaskConical} tone="warning" size={56} shape="circle" />
        <TonePill tone="warning" icon={FlaskConical} size="md" label={t("fees.simulated.pill")} />
        <Text variant="title1" className="font-bold" style={TABULAR}>
          {fmt.money(result?.amountPaise ?? 0)}
        </Text>
        {result?.paymentNumber ? (
          <Text variant="footnote" color="muted" style={TABULAR}>
            {result.paymentNumber}
          </Text>
        ) : null}
        <Text variant="subhead" color="muted" className="text-center">
          {isProductionBuild ? t("fees.simulated.prodBody") : t("fees.simulated.body")}
        </Text>
      </View>
      <Button label={t("common.done")} size="lg" isFullWidth onPress={onClose} />
    </Sheet>
  );
}

// ─── Refund request ─────────────────────────────────────────────────────────

/**
 * Student refund request (web StudentRefundRequestForm, D7): pick one of your
 * own captured, non-simulated payments, an amount up to its refundable
 * balance, and a reason (3–500). Mode is always ORIGINAL_METHOD (the payout
 * method is an accountant decision). Only rendered once B20 is deployed.
 */
export function RefundRequestSheet({
  studentId,
  refunds,
  isOpen,
  onOpenChange,
  onSubmitted,
}: {
  studentId: string;
  refunds: readonly StudentRefundRow[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted: (refundNumber: string) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const paymentsQ = useRefundablePayments(studentId, isOpen);
  const inFlight = useRef(false);
  const request = useRequestRefund(studentId);
  const muted = useCSSColor("mutedForeground");
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPaymentId(null);
    setAmount("");
    setReason("");
    setTouched(false);
    setServerError(null);
  }, [isOpen]);

  const options = useMemo(
    () =>
      (paymentsQ.data ?? [])
        .map((p) => ({ payment: p, refundable: refundableBalance(p.amount_paise, refunds, p.id) }))
        .filter((o) => o.refundable > 0),
    [paymentsQ.data, refunds],
  );
  const selected = options.find((o) => o.payment.id === paymentId) ?? null;
  const amountPaise = parseRupeesToPaise(amount);
  const trimmed = reason.trim();

  const amountError = !selected
    ? null
    : amount.trim() === ""
      ? t("fees.refunds.form.amountRequired")
      : amountPaise === null || amountPaise < 1
        ? t("fees.refunds.form.amountInvalid")
        : amountPaise > selected.refundable
          ? t("fees.refunds.form.amountTooHigh", { amount: fmt.money(selected.refundable) })
          : null;
  const reasonError =
    trimmed.length < REFUND_REASON_MIN
      ? t("fees.refunds.form.reasonShort", { min: REFUND_REASON_MIN })
      : trimmed.length > REFUND_REASON_MAX
        ? t("fees.refunds.form.reasonLong", { max: REFUND_REASON_MAX })
        : null;
  const isValid = !!selected && amountPaise !== null && !amountError && !reasonError;

  const submit = () => {
    // Synchronous lock: `request.isPending` only flips on the next render, and a
    // second PENDING_APPROVAL row has no idempotency key to stop it server-side.
    if (inFlight.current || request.isPending) return;
    setTouched(true);
    setServerError(null);
    if (!selected || amountPaise === null || !isValid) {
      haptics.warning();
      return;
    }
    const payment: RefundablePayment = selected.payment;
    inFlight.current = true;
    request.mutate(
      { payment, amountPaise, reason: trimmed },
      {
        onSettled: () => {
          inFlight.current = false;
        },
        onSuccess: (row) => {
          haptics.success();
          onSubmitted(row.refund_number);
          onOpenChange(false);
        },
        onError: (e) => {
          haptics.error();
          setServerError(t(`fees.refunds.errors.${e instanceof RefundRequestError ? e.code : "generic"}`));
        },
      },
    );
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!request.isPending) onOpenChange(open);
      }}
      title={t("fees.refunds.form.title")}
      description={t("fees.refunds.form.description")}
      snapPoints={["90%"]}
      hasCloseButton={!request.isPending}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 pb-6">
        {serverError ? <Banner tone="danger" icon={CircleAlert} title={t("fees.refunds.form.failed")} description={serverError} /> : null}

        <View className="gap-2">
          <Text variant="subhead" className="font-semibold">
            {t("fees.refunds.form.payment")}
          </Text>
          {paymentsQ.isLoading ? (
            <ActivityIndicator accessibilityLabel={t("common.loading")} />
          ) : paymentsQ.isError ? (
            <Banner
              tone="danger"
              icon={CircleAlert}
              title={t("fees.refunds.form.paymentsError")}
              action={{ label: t("common.retry"), onPress: () => void paymentsQ.refetch() }}
            />
          ) : options.length === 0 ? (
            <Text variant="footnote" color="muted">
              {t("fees.refunds.form.noPayments")}
            </Text>
          ) : (
            <View className="gap-2" accessibilityRole="radiogroup">
              {options.map(({ payment, refundable }) => {
                const isSelected = payment.id === paymentId;
                return (
                  <Pressable
                    key={payment.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={t("fees.refunds.form.paymentOption", {
                      number: payment.payment_number,
                      amount: fmt.money(payment.amount_paise),
                      refundable: fmt.money(refundable),
                    })}
                    onPress={() => {
                      haptics.selection();
                      setPaymentId(payment.id);
                      if (amount.trim() === "") setAmount(paiseToInput(refundable));
                    }}
                    className={cx(
                      "flex-row items-center gap-3 rounded-2xl border px-4 py-3",
                      isSelected ? "border-primary bg-subtle" : "border-border bg-card",
                    )}
                    style={{ minHeight: 56, borderCurve: "continuous" }}
                  >
                    <View
                      className={cx(
                        "items-center justify-center rounded-full border-2",
                        isSelected ? "border-primary" : "border-border",
                      )}
                      style={{ width: 22, height: 22 }}
                    >
                      {isSelected ? <View className="rounded-full bg-primary" style={{ width: 10, height: 10 }} /> : null}
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text variant="subhead" className="font-semibold" style={TABULAR}>
                        {payment.payment_number}
                      </Text>
                      <Text variant="footnote" color="muted" style={TABULAR}>
                        {t("fees.refunds.form.paymentMeta", {
                          amount: fmt.money(payment.amount_paise),
                          date: fmt.date(payment.paid_at ?? payment.created_at),
                        })}
                      </Text>
                    </View>
                    <Text variant="footnote" className="font-semibold" style={TABULAR}>
                      {t("fees.refunds.form.upTo", { amount: fmt.money(refundable) })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {touched && !selected && options.length > 0 ? (
            <Text variant="footnote" color="destructive">
              {t("fees.refunds.form.paymentRequired")}
            </Text>
          ) : null}
        </View>

        <TextInputField
          label={t("fees.refunds.form.amount")}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          inputMode="decimal"
          placeholder={t("fees.refunds.form.amountPlaceholder")}
          leading={<IndianRupee size={18} color={muted} />}
          isRequired
          isDisabled={!selected || request.isPending}
          errorMessage={touched || amount !== "" ? amountError : null}
        />
        <TextInputField
          label={t("fees.refunds.form.reason")}
          value={reason}
          onChangeText={setReason}
          placeholder={t("fees.refunds.form.reasonPlaceholder")}
          multiline
          minLines={4}
          maxLength={REFUND_REASON_MAX}
          isRequired
          isDisabled={request.isPending}
          description={t("fees.refunds.form.reasonCount", { count: trimmed.length, max: REFUND_REASON_MAX })}
          errorMessage={touched ? reasonError : null}
        />

        <Banner tone="info" icon={Send} description={t("fees.refunds.form.approvalNote")} />

        {selected && amountPaise !== null && !amountError ? (
          <Text variant="footnote" color="muted" className="text-center">
            {t("fees.refunds.form.summary", { amount: fmt.money(amountPaise), number: selected.payment.payment_number })}
          </Text>
        ) : null}

        <Button
          label={t("fees.refunds.form.submit")}
          icon={Send}
          size="lg"
          isFullWidth
          isLoading={request.isPending}
          isDisabled={options.length === 0}
          onPress={submit}
        />
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Misc ───────────────────────────────────────────────────────────────────

/** "Continue on web" link row used where the app defers to the web portal. */
export function WebLinkButton({ label, url, onClosed }: { label: string; url: string; onClosed?: () => void }) {
  const openWebPage = useOpenWebPage();
  return (
    <Button
      label={label}
      icon={ExternalLink}
      variant="outline"
      size="md"
      onPress={() => openWebPage(url, onClosed)}
    />
  );
}
