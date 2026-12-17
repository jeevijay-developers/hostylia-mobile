/**
 * Student Fees tab (Phase 2; web student.fees.tsx + StudentFeesScreen).
 *
 * - Total due hero (outstanding balance of non-cancelled invoices, overdue /
 *   pending / all-paid pill), the same numbers as Home's dues card (shared
 *   query `feesKeys.invoices`).
 * - Quick actions: Pay fees (opens the oldest overdue, else soonest pending
 *   invoice), Receipts, Payment history, Refunds.
 * - Invoices: native segmented status filter (All / Paid / Pending / Overdue,
 *   web buckets, with counts) plus a billing-year filter when invoices span
 *   more than one year; each card opens the invoice and, when the student may
 *   pay (`finance` edit, web canPay) and something is owed, has Pay.
 * - Next due strip (earliest still-owed invoice due today or later).
 * - Pay → `usePayInvoice` (Easebuzz in-app checkout, webhook confirmation; never
 *   marked paid from the client).
 * KYC-gated like web (the screen never mounts before KYC is verified), so the
 * old inline KYC banner and disabled states are gone.
 */
import { useRouter } from "expo-router";
import { CircleAlert, CreditCard, History, Info, ReceiptText, Undo2 } from "lucide-react-native";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Card, EmptyState, Reveal, Screen, Text } from "@/design";
import {
  FeesHero,
  FeesSkeleton,
  InvoiceBrowser,
  NextDueCard,
  QuickAction,
  useFeeDates,
  usePayInvoice,
} from "@/features/fees/components";
import { summariseInvoices } from "@/features/fees/model";
import { useStudentInvoices } from "@/features/fees/queries";
import { useStudentFeesViewer } from "@/features/fees/student-viewer";
import { StudentKycGate } from "@/features/student/kyc/components";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";

function StudentFeesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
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

  let body;
  if (isLoading) {
    body = <FeesSkeleton />;
  } else if (!studentId && !isError) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          title={t("fees.notLinkedTitle")}
          description={t("fees.notLinkedBody")}
          isCompact
        />
      </Card>
    );
  } else if (isError && rows.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.loadError")}
          action={{
            label: t("common.retry"),
            onPress: () => {
              viewer.refetchStudent();
              void invoicesQ.refetch();
            },
          }}
          isCompact
        />
      </Card>
    );
  } else {
    body = (
      <>
        <Reveal index={0}>
          <FeesHero
            totalDuePaise={summary.totalDuePaise}
            overdueCount={summary.overdueCount}
            pendingCount={summary.pendingCount}
            fmt={dates.fmt}
          />
        </Reveal>

        <Reveal index={1}>
          <View className="gap-3">
            <View className="flex-row gap-3">
              <QuickAction
                icon={CreditCard}
                label={t("fees.actions.pay")}
                isDisabled={!canPay || !summary.payTarget}
                accessibilityHint={
                  !canPay ? t("fees.pay.notEnabled") : !summary.payTarget ? t("fees.actions.nothingToPay") : t("fees.actions.payHint")
                }
                onPress={() => {
                  if (summary.payTarget) viewer.open.invoice(summary.payTarget.id);
                }}
              />
              <QuickAction
                icon={ReceiptText}
                label={t("fees.actions.receipts")}
                onPress={() => viewer.open.payments({ mode: "receipts" })}
              />
            </View>
            <View className="flex-row gap-3">
              <QuickAction
                icon={History}
                label={t("fees.actions.history")}
                onPress={() => viewer.open.payments({ mode: "history" })}
              />
              <QuickAction icon={Undo2} label={t("fees.actions.refunds")} onPress={() => router.push(studentStack.refunds)} />
            </View>
          </View>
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

        {summary.nextDue ? (
          <NextDueCard
            invoice={summary.nextDue}
            dates={dates}
            onPress={() => {
              if (summary.nextDue) viewer.open.invoice(summary.nextDue.id);
            }}
          />
        ) : null}

        <InvoiceBrowser
          rows={rows}
          today={today}
          dates={dates}
          canPay={canPay}
          payFlow={payFlow}
          onOpen={viewer.open.invoice}
          emptyBody={t("fees.invoices.emptyBody")}
        />
        <Text variant="footnote" color="muted" className="text-center">
          {t("fees.pay.webhookNote")}
        </Text>
      </>
    );
  }

  return (
    <>
      <Screen
        refreshing={invoicesQ.isRefetching}
        onRefresh={() => {
          viewer.refetchStudent();
          void invoicesQ.refetch();
        }}
        contentClassName="gap-4"
      >
        {body}
      </Screen>
      {payFlow.element}
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentFeesScreenRoute() {
  return (
    <StudentKycGate>
      <StudentFeesScreen />
    </StudentKycGate>
  );
}
