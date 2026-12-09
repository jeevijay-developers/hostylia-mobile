/**
 * One resident, finance-only (Accountant Students tab and every finance
 * detail's "Open resident"; V2-PLAN §7 Phase 4 item 7, read-only portal).
 *
 * S3: who (name, admission number, status), where and on what terms (the
 * stay's room / bed when readable, fee plan, rent and deposit agreed), and
 * the money: what is owed, what was paid (this financial year and in total),
 * the deposit held, the latest invoices and payments, and the deposit
 * entries. No phone, email, guardians, KYC, attendance, complaints or gate
 * data: those stay with the Hostel Admin / Warden (web opens a student's
 * profile to an Accountant only with a student key).
 *
 * Every row opens the read-only finance detail inside the current tab; "See
 * all" opens the Payments / Invoices tab searched by the admission number.
 * Recording payments and adding charges stay on the web (V1 read-only).
 */
import { Stack, useRouter } from "expo-router";
import {
  CalendarRange,
  ExternalLink,
  IndianRupee,
  PiggyBank,
  Receipt,
  SearchX,
  Tag,
  TrendingUp,
  Wallet,
  WalletCards,
} from "lucide-react-native";
import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Avatar,
  Button,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonCard,
  StatTile,
  Text,
  TonePill,
} from "@/design";
import { InvoiceStatusPill, PaymentStatusPill, useFeeDates } from "@/features/fees/components";
import { invoiceVisual, paymentModeKey, paymentVisual } from "@/features/fees/model";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { StudentDepositSection } from "@/features/staff/students/components/StudentDetailExtras";
import { studentStatusLabel, studentStatusVisual } from "@/features/staff/students/model";
import { useStudentDepositLedger, useStudentInvoices, useStudentPayments } from "@/features/staff/students/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { accountantTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";

import { FinanceErrorState, TABULAR } from "../components/FinanceBits";
import { useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinance } from "../context";
import { useFeePlans } from "../fee-plans";
import { FinanceNoProperty } from "../screens/FinanceNoProperty";
import { ACCOUNTANT_FINANCE_WEB } from "./AccountantFinanceProvider";
import { useAccountantStudent } from "./students";
import { accountantCanManageStudentsOnWeb } from "./web-modules";

/** Rows shown per section; the full list is the tab, searched by admission number. */
const SECTION_ROWS = 8;

function SectionCard({ children }: { children: ReactNode }) {
  return <Card padded={false}>{children}</Card>;
}

export function AccountantStudentScreen({
  studentId,
  fallbackName,
  onBackFallback,
}: {
  studentId: string | null;
  fallbackName: string | null;
  onBackFallback: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const { scope, permissions: p, nav } = useFinance();
  const openWeb = useOpenFinanceWeb();
  // Student keys granted on web (edit / status / KYC / give notice there; the phone stays finance-only, S3).
  const canManageOnWeb = accountantCanManageStudentsOnWeb(useShellWorkspace().permissions.bag);
  const day = useStaffToday(scope.propertyId);
  const dates = useFeeDates(day.tz);
  // Calendar dates ("YYYY-MM-DD"): formatted on UTC so they never shift a day.
  const cal = useFeeDates("UTC");
  const fmt = dates.fmt;
  useStaffRealtime(scope.propertyId);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const studentQ = useAccountantStudent(scope, studentId);
  const student = studentQ.data ?? null;
  const stay = student?.stay ?? null;
  const invoicesQ = useStudentInvoices(scope, student ? student.id : null, p.canViewInvoices);
  const paymentsQ = useStudentPayments(scope, student ? student.id : null, day.today, p.canViewPayments && day.isReady);
  const depositQ = useStudentDepositLedger(scope, student ? student.id : null, p.canViewPayments);
  const plansQ = useFeePlans(scope, p.canViewFeePlans && !!stay?.feePlanId);

  const title = student?.fullName ?? fallbackName ?? t("accountantStudents.detail.title");
  const header = <Stack.Screen options={{ title }} />;

  if (!scope.propertyId) return <FinanceNoProperty />;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else onBackFallback();
  };

  if (!studentId || (studentQ.isSuccess && !student)) {
    return (
      <Screen bottomInset="tabs">
        {header}
        <Card>
          <EmptyState
            icon={SearchX}
            title={t("accountantStudents.detail.notFound")}
            description={t("accountantStudents.detail.notFoundBody")}
            action={{ label: t("finance.back"), onPress: goBack }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }
  if (studentQ.isError && !student) {
    return (
      <Screen bottomInset="tabs">
        {header}
        <Card>
          <FinanceErrorState
            error={studentQ.error}
            title={t("accountantStudents.detail.loadError")}
            onRetry={() => void studentQ.refetch()}
            where="AccountantStudentScreen"
          />
        </Card>
      </Screen>
    );
  }
  if (!student) {
    return (
      <Screen bottomInset="tabs">
        {header}
        <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
          <SkeletonCard lines={4} />
          <SkeletonCard lines={3} />
          <SkeletonCard lines={5} />
        </View>
      </Screen>
    );
  }

  const status = student.isArchived ? "ARCHIVED" : student.status;
  const statusVisual = studentStatusVisual(status);
  const statusLabel = studentStatusLabel(t, status);
  const place = stay
    ? [stay.room ? t("staffStudents.stay.room", { n: stay.room }) : null, stay.bed ? t("staffStudents.stay.bed", { code: stay.bed }) : null]
        .filter(Boolean)
        .join(" · ")
    : "";
  const planName = stay?.feePlanId ? (plansQ.data?.find((plan) => plan.id === stay.feePlanId)?.name ?? null) : null;
  const stayLabel = stay ? t(`staffStudents.stay.status.${stay.status}`, { defaultValue: stay.status }) : null;
  const stayRange = stay?.startDate
    ? stay.endDate
      ? t("staffStudents.stay.range", { from: cal.day(stay.startDate), to: cal.day(stay.endDate) })
      : t("staffStudents.stay.since", { date: cal.day(stay.startDate) })
    : null;

  const owedPaise = invoicesQ.data?.duesPaise ?? null;
  const deposit = depositQ.data;
  const searchTerm = student.admissionNumber || student.fullName;

  const onRefresh = () => {
    setPullRefreshing(true);
    void Promise.allSettled([
      studentQ.refetch(),
      p.canViewInvoices ? invoicesQ.refetch() : Promise.resolve(),
      p.canViewPayments ? paymentsQ.refetch() : Promise.resolve(),
      p.canViewPayments ? depositQ.refetch() : Promise.resolve(),
    ]).finally(() => setPullRefreshing(false));
  };

  const invoiceRows = (invoicesQ.data?.rows ?? []).slice(0, SECTION_ROWS);
  const paymentRows = (paymentsQ.data?.rows ?? []).slice(0, SECTION_ROWS);

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh} bottomInset="tabs" contentClassName="gap-5">
      {header}

      <Reveal index={0}>
        <Card className="gap-4 p-5">
          <View className="flex-row items-center gap-3">
            <Avatar name={student.fullName} size="lg" isDecorative />
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="title3" accessibilityRole="header" numberOfLines={2}>
                {student.fullName}
              </Text>
              <Text variant="subhead" color="muted" numberOfLines={1}>
                {[student.admissionNumber, place].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <TonePill tone={statusVisual.tone} icon={statusVisual.icon} label={statusLabel} size="sm" />
          </View>
          <View>
            <KeyValueRow
              icon={Tag}
              label={t("finance.fields.plan")}
              value={stay?.feePlanId ? (planName ?? (p.canViewFeePlans && plansQ.isLoading ? "…" : t("accountantStudents.detail.planUnknown"))) : t("accountantStudents.detail.noPlan")}
            />
            {stay?.rentPaise !== null && stay?.rentPaise !== undefined ? (
              <KeyValueRow label={t("accountantStudents.detail.rent")} value={fmt.money(stay.rentPaise)} hasDivider />
            ) : null}
            {stay?.depositPaise !== null && stay?.depositPaise !== undefined ? (
              <KeyValueRow label={t("accountantStudents.detail.depositAgreed")} value={fmt.money(stay.depositPaise)} hasDivider />
            ) : null}
            <KeyValueRow
              icon={CalendarRange}
              label={t("accountantStudents.detail.stay")}
              value={stay ? [stayLabel, stayRange].filter(Boolean).join(" · ") : t("accountantStudents.detail.noStay")}
              hasDivider
            />
          </View>
        </Card>
      </Reveal>

      {p.canViewInvoices || p.canViewPayments ? (
        <Reveal index={1}>
          <View className="gap-3">
            <View className="flex-row gap-3">
              {p.canViewInvoices ? (
                <StatTile
                  className="flex-1"
                  icon={IndianRupee}
                  tone={owedPaise && owedPaise > 0 ? "danger" : "success"}
                  label={t("accountantStudents.kpi.owed")}
                  value={invoicesQ.isError ? "—" : owedPaise === null ? null : fmt.money(owedPaise)}
                  isLoading={invoicesQ.isLoading}
                  caption={invoicesQ.isError ? t("staffReports.kpi.retry") : owedPaise && owedPaise > 0 ? t("accountantStudents.kpi.owedCaption") : t("accountantStudents.kpi.owedNone")}
                  onPress={invoicesQ.isError ? () => void invoicesQ.refetch() : undefined}
                />
              ) : null}
              {p.canViewPayments ? (
                <StatTile
                  className="flex-1"
                  icon={PiggyBank}
                  tone="info"
                  label={t("accountantStudents.kpi.deposit")}
                  value={depositQ.isError ? "—" : deposit ? fmt.money(deposit.balancePaise) : null}
                  isLoading={depositQ.isLoading}
                  caption={depositQ.isError ? t("staffReports.kpi.retry") : t("accountantStudents.kpi.depositCaption")}
                  onPress={depositQ.isError ? () => void depositQ.refetch() : undefined}
                />
              ) : null}
            </View>
            {p.canViewPayments ? (
              <View className="flex-row gap-3">
                <StatTile
                  className="flex-1"
                  icon={TrendingUp}
                  tone="success"
                  label={t("accountantStudents.kpi.paidYear")}
                  value={paymentsQ.isError ? "—" : paymentsQ.data ? fmt.money(paymentsQ.data.thisYearPaise) : null}
                  isLoading={paymentsQ.isLoading}
                  caption={paymentsQ.isError ? t("staffReports.kpi.retry") : t("accountantStudents.kpi.paidYearCaption")}
                  onPress={paymentsQ.isError ? () => void paymentsQ.refetch() : undefined}
                />
                <StatTile
                  className="flex-1"
                  icon={Wallet}
                  tone="brand"
                  label={t("accountantStudents.kpi.paidTotal")}
                  value={paymentsQ.isError ? "—" : paymentsQ.data ? fmt.money(paymentsQ.data.totalPaise) : null}
                  isLoading={paymentsQ.isLoading}
                  caption={paymentsQ.isError ? t("staffReports.kpi.retry") : t("accountantStudents.kpi.paidTotalCaption")}
                  onPress={paymentsQ.isError ? () => void paymentsQ.refetch() : undefined}
                />
              </View>
            ) : null}
            <Text variant="caption1" color="muted" className="px-1">
              {t("finance.notPnl")}
            </Text>
          </View>
        </Reveal>
      ) : null}

      {p.canViewInvoices ? (
        <View className="gap-2">
          <SectionHeader
            title={t("staffStudents.fees.invoices")}
            subtitle={invoicesQ.data ? t("accountantStudents.detail.invoiceCount", { count: invoicesQ.data.total }) : undefined}
            actionLabel={(invoicesQ.data?.total ?? 0) > invoiceRows.length ? t("finance.seeAll") : undefined}
            actionAccessibilityLabel={t("accountantStudents.detail.seeAllInvoices")}
            onAction={() => shellNavigate({ pathname: accountantTab.invoices, params: { q: searchTerm } })}
          />
          {invoicesQ.isLoading ? (
            <SkeletonCard lines={3} />
          ) : invoicesQ.isError ? (
            <SectionCard>
              <EmptyState
                icon={Receipt}
                tone="danger"
                title={t("finance.loadError")}
                action={{ label: t("common.retry"), onPress: () => void invoicesQ.refetch() }}
                isCompact
              />
            </SectionCard>
          ) : invoiceRows.length === 0 ? (
            <SectionCard>
              <EmptyState icon={Receipt} title={t("staffStudents.fees.noInvoices")} isCompact />
            </SectionCard>
          ) : (
            <SectionCard>
              {invoiceRows.map((inv, i) => {
                const v = invoiceVisual(inv, day.today);
                const owed = inv.status !== "VOID" && inv.balance_paise > 0;
                const amount = fmt.money(owed ? inv.balance_paise : inv.total_paise);
                return (
                  <Fragment key={inv.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={inv.invoice_number}
                      subtitle={t("staffStudents.fees.invoiceLine", { total: fmt.money(inv.total_paise), date: cal.day(inv.due_date) })}
                      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
                      trailing={
                        <View className="items-end gap-1">
                          <Text variant="headline" style={TABULAR}>
                            {amount}
                          </Text>
                          <InvoiceStatusPill row={inv} today={day.today} />
                        </View>
                      }
                      trailingAccessibilityLabel={`${owed ? t("finance.invoices.balanceA11y", { amount }) : amount}, ${t(v.labelKey)}`}
                      onPress={() => nav.toInvoice(inv.id)}
                      accessibilityHint={t("finance.invoices.openHint")}
                    />
                  </Fragment>
                );
              })}
            </SectionCard>
          )}
        </View>
      ) : null}

      {p.canViewPayments ? (
        <View className="gap-2">
          <SectionHeader
            title={t("staffStudents.fees.payments")}
            subtitle={paymentsQ.data ? t("accountantStudents.detail.paymentCount", { count: paymentsQ.data.total }) : undefined}
            actionLabel={(paymentsQ.data?.total ?? 0) > paymentRows.length ? t("finance.seeAll") : undefined}
            actionAccessibilityLabel={t("accountantStudents.detail.seeAllPayments")}
            onAction={() => shellNavigate({ pathname: accountantTab.payments, params: { q: searchTerm } })}
          />
          {paymentsQ.isLoading || !day.isReady ? (
            <SkeletonCard lines={3} />
          ) : paymentsQ.isError ? (
            <SectionCard>
              <EmptyState
                icon={WalletCards}
                tone="danger"
                title={t("finance.loadError")}
                action={{ label: t("common.retry"), onPress: () => void paymentsQ.refetch() }}
                isCompact
              />
            </SectionCard>
          ) : paymentRows.length === 0 ? (
            <SectionCard>
              <EmptyState icon={WalletCards} title={t("staffStudents.fees.noPayments")} isCompact />
            </SectionCard>
          ) : (
            <SectionCard>
              {paymentRows.map((pay, i) => {
                const v = paymentVisual(pay.status);
                const amount = fmt.money(pay.amount_paise);
                return (
                  <Fragment key={pay.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={amount}
                      subtitle={[pay.payment_number || "—", t(paymentModeKey(pay.mode))].join(" · ")}
                      meta={fmt.dateTime(pay.paid_at ?? pay.created_at)}
                      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
                      trailing={<PaymentStatusPill status={pay.status} />}
                      trailingAccessibilityLabel={t(v.labelKey)}
                      onPress={() => nav.toPayment(pay.id)}
                      accessibilityHint={t("finance.payments.openHint")}
                    />
                  </Fragment>
                );
              })}
            </SectionCard>
          )}
        </View>
      ) : null}

      {p.canViewPayments ? (
        <View className="gap-3">
          <StudentDepositSection
            data={depositQ.data}
            isLoading={depositQ.isLoading}
            isError={depositQ.isError}
            onRetry={() => void depositQ.refetch()}
            tz={day.tz}
          />
          <Button
            label={t("accountantStudents.detail.openLedger")}
            icon={PiggyBank}
            variant="secondary"
            isFullWidth
            onPress={() => nav.toDepositLedger({ studentId: student.id })}
            accessibilityHint={t("accountantStudents.detail.openLedgerHint")}
          />
        </View>
      ) : null}

      {!p.canViewInvoices && !p.canViewPayments ? (
        <Card>
          <EmptyState icon={Wallet} title={t("accountantPortal.noAccess.title")} description={t("accountantStudents.detail.noFinance")} isCompact />
        </Card>
      ) : null}

      <View className="gap-2">
        <Text variant="footnote" color="muted" className="px-1">
          {canManageOnWeb ? t("accountantWeb.student.granted") : t("accountantStudents.detail.readOnly")}
        </Text>
        <Button
          label={canManageOnWeb ? t("accountantWeb.student.open") : t("shell.continueOnWeb")}
          icon={ExternalLink}
          variant={canManageOnWeb ? "secondary" : "tertiary"}
          accessibilityHint={t("staff.webModules.hint")}
          // Web accountantCanOpenStudentProfile: a student key opens the full workspace there.
          onPress={() =>
            openWeb(
              canManageOnWeb
                ? `${ACCOUNTANT_FINANCE_WEB.students}/${encodeURIComponent(student.id)}`
                : ACCOUNTANT_FINANCE_WEB.students,
            )
          }
        />
      </View>
    </Screen>
  );
}
