/**
 * Student Fees tab, Liquid Glass (2026-12; web student.fees.tsx +
 * StudentFeesScreen). Over the ambient ground, top to bottom:
 *
 * - The glass tab header (Hostylia lockup, bell, avatar; "Fees").
 * - Outstanding hero: total of non-cancelled invoices, overdue / pending /
 *   all-paid chip, the same numbers as Home's fees hero (shared query
 *   `feesKeys.invoices`). "Pay now" (the student may pay, web canPay, and
 *   something is owed) opens Review payment for the oldest overdue, else
 *   the soonest pending invoice.
 * - Quick actions: Receipts, Payment history, Refunds.
 * - Next due row (earliest still-owed invoice due today or later).
 * - Invoices: status segments (All / Paid / Pending / Overdue, with counts),
 *   a billing-year filter when invoices span more than one year, frosted
 *   invoice rows (Pay now on each when payable).
 * - Pay → `usePayInvoice` (Review payment → Easebuzz in-app checkout →
 *   webhook confirmation; never marked paid from the client).
 * KYC-gated like web (the screen never mounts before KYC is verified); the
 * gate states keep the glass header.
 */
import { useRouter } from "expo-router";
import { CalendarDays, CircleAlert, History, Info, ReceiptText, Undo2 } from "lucide-react-native";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";

import { Banner, EmptyState, FrostCard, GlassRowCard, GlassScreen, Reveal } from "@/design";
import { useFeeDates, usePayInvoice } from "@/features/fees/components";
import { FeesGlassSkeleton, GlassInvoiceBrowser } from "@/features/fees/glass/GlassInvoiceBrowser";
import { OutstandingHero } from "@/features/fees/glass/OutstandingHero";
import { summariseInvoices } from "@/features/fees/model";
import { useStudentInvoices } from "@/features/fees/queries";
import { useStudentFeesViewer } from "@/features/fees/student-viewer";
import { QuickActionRow, type GlassQuickAction } from "@/features/student/home-glass";
import { StudentKycGate } from "@/features/student/kyc/components";
import { StudentTabHeader } from "@/features/student/StudentTabHeader";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useGlassUi } from "@/theme/use-theme-colors";

function FeesHeader() {
  const { t } = useTranslation();
  return <StudentTabHeader title={t("student.feesTitle")} subtitle={t("student.feesDesc")} />;
}

function StudentFeesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const c = useGlassUi();
  const viewer = useStudentFeesViewer();
  const { studentId, canPay } = viewer;
  const { tz, today } = usePropertyToday(viewer.propertyId);
  const dates = useFeeDates(tz);
  const invoicesQ = useStudentInvoices(studentId);
  const payFlow = usePayInvoice(studentId, {
    payer: viewer.payer,
    prefill: viewer.prefill,
    webFeesUrl: viewer.webFeesUrl,
    documents: viewer.documents,
  });

  const rows = useMemo(() => invoicesQ.data ?? [], [invoicesQ.data]);
  const summary = useMemo(() => summariseInvoices(rows, today), [rows, today]);

  const isLoading = viewer.isStudentLoading || (!!studentId && invoicesQ.isLoading);
  const isError = viewer.isStudentError || invoicesQ.isError;
  const refetchAll = () => {
    viewer.refetchStudent();
    void invoicesQ.refetch();
  };

  const actions: GlassQuickAction[] = [
    {
      key: "receipts",
      label: t("fees.actions.receipts"),
      icon: ReceiptText,
      color: c.actionIssue,
      onPress: () => viewer.open.payments({ mode: "receipts" }),
    },
    {
      key: "history",
      label: t("fees.actions.history"),
      icon: History,
      color: c.actionLeave,
      onPress: () => viewer.open.payments({ mode: "history" }),
    },
    {
      key: "refunds",
      label: t("fees.actions.refunds"),
      icon: Undo2,
      color: c.actionNotices,
      onPress: () => router.push(studentStack.refunds),
    },
  ];

  let body;
  if (isLoading) {
    body = <FeesGlassSkeleton />;
  } else if (!studentId && !isError) {
    body = (
      <FrostCard>
        <EmptyState icon={CircleAlert} title={t("fees.notLinkedTitle")} description={t("fees.notLinkedBody")} isCompact />
      </FrostCard>
    );
  } else if (isError && rows.length === 0) {
    body = (
      <FrostCard>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.loadError")}
          action={{ label: t("common.retry"), onPress: refetchAll }}
          isCompact
        />
      </FrostCard>
    );
  } else {
    const payTarget = summary.payTarget;
    const nextDue = summary.nextDue;
    body = (
      <>
        <Reveal index={1}>
          <OutstandingHero
            totalDuePaise={summary.totalDuePaise}
            overdueCount={summary.overdueCount}
            pendingCount={summary.pendingCount}
            fmt={dates.fmt}
            onPay={canPay && payTarget ? () => payFlow.pay(payTarget) : undefined}
          />
        </Reveal>

        <Reveal index={2}>
          <QuickActionRow actions={actions} />
        </Reveal>

        {!canPay && !viewer.isPayPending && summary.totalDuePaise > 0 ? (
          <Banner tone="info" icon={Info} description={t("fees.pay.notEnabledBody")} />
        ) : null}
        {isError ? (
          <Banner
            tone="warning"
            icon={CircleAlert}
            title={t("fees.staleTitle")}
            action={{ label: t("common.retry"), onPress: () => void invoicesQ.refetch() }}
          />
        ) : null}

        {nextDue ? (
          <GlassRowCard
            icon={CalendarDays}
            title={t("fees.nextDue.title")}
            subtitle={t("fees.nextDue.line", {
              amount: dates.fmt.money(nextDue.balance_paise),
              date: dates.day(nextDue.due_date),
            })}
            onPress={() => viewer.open.invoice(nextDue.id)}
            accessibilityLabel={t("fees.nextDue.a11y", {
              amount: dates.fmt.money(nextDue.balance_paise),
              date: dates.day(nextDue.due_date),
              number: nextDue.invoice_number,
            })}
          />
        ) : null}

        <Reveal index={3}>
          <GlassInvoiceBrowser
            rows={rows}
            today={today}
            dates={dates}
            canPay={canPay}
            payFlow={payFlow}
            onOpen={viewer.open.invoice}
            emptyBody={t("fees.invoices.emptyBody")}
          />
        </Reveal>
        <Text style={[styles.note, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
          {t("fees.pay.webhookNote")}
        </Text>
      </>
    );
  }

  return (
    <>
      <GlassScreen header={<FeesHeader />} refreshing={invoicesQ.isRefetching} onRefresh={refetchAll}>
        {body}
      </GlassScreen>
      {payFlow.element}
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentFeesScreenRoute() {
  return (
    <StudentKycGate header={<FeesHeader />}>
      <StudentFeesScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 10.4, lineHeight: 14.4, textAlign: "center" },
});
