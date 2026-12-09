/**
 * The student's own fees viewer (see `viewer.ts`): own invoices, Pay with
 * the `finance` edit permission (web canPay; not before the bag loads),
 * checkout prefilled with the student's own details.
 */
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useStudentPermissions } from "@/features/permissions/student";
import { studentStack, studentTab } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

import { WEB_FEES_URL } from "./components";
import type { FeesViewer } from "./viewer";

export function useStudentFeesViewer(): FeesViewer & { refetchStudent: () => void; isStudentError: boolean } {
  const { t } = useTranslation();
  const router = useRouter();
  const student = useStudentSelf();
  const permissions = useStudentPermissions();
  const canPay = !permissions.isLoading && permissions.can("finance", "edit");
  const self = student.data ?? null;
  const { refetch } = student;

  return useMemo(
    () => ({
      payer: "student" as const,
      studentId: self?.id ?? null,
      isStudentLoading: student.isLoading,
      isStudentError: student.isError,
      refetchStudent: () => void refetch(),
      propertyId: self?.property_id ?? null,
      canPay,
      isPayPending: permissions.isLoading,
      payBlockedNote: canPay ? null : t("fees.pay.notEnabledBody"),
      prefill: {
        name: self?.full_name ?? undefined,
        email: self?.email ?? undefined,
        contact: self?.phone ?? undefined,
      },
      documents: {},
      webFeesUrl: WEB_FEES_URL,
      copy: { invoiceNotFound: t("fees.detail.notFoundBody"), receiptNotFound: t("fees.receipt.notFoundBody") },
      open: {
        invoice: (id: string) => router.push({ pathname: studentStack.invoiceDetail, params: { id } }),
        receipt: (id: string) => router.push({ pathname: studentStack.receipt, params: { id } }),
        payments: ({ mode, invoiceId }: { mode: "history" | "receipts"; invoiceId?: string }) =>
          router.push({ pathname: studentStack.payments, params: invoiceId ? { mode, invoiceId } : { mode } }),
        feesTab: () => router.replace(studentTab.fees),
      },
    }),
    [canPay, permissions.isLoading, refetch, router, self, student.isError, student.isLoading, t],
  );
}
