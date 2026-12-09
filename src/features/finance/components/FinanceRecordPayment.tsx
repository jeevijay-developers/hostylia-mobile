/**
 * Record cash / offline payment from the finance views (web
 * RecordPropertyPaymentDialog with `initialInvoiceId`): the invoice is chosen
 * first (an invoice row, the invoice detail, or the "pick an invoice" dues
 * list), then the shared staff `RecordPaymentSheet` records it through B12
 * `record-cash-payment` only: idempotency key per intent, audit row and
 * receipt server-side, never a client-side payment insert, nothing optimistic.
 *
 * Gating (contract §5.2 B12): while B12 is missing from
 * `backend_capabilities` the action becomes "Record payment on web"; the
 * sheet still maps a late NotDeployedError to the same hand-off.
 */
import { useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useNotify } from "@/design";
import { invalidateStaffDomains } from "@/features/staff/keys";
import { RecordPaymentSheet, type PayableInvoice } from "@/features/staff/students/components/RecordPaymentSheet";
import { useBackendCapability } from "@/lib/backend-capabilities";

import { useFinance } from "../context";
import { isPayableInvoice } from "../model";

export interface RecordPaymentTarget {
  studentId: string;
  studentName: string;
  invoice: { id: string; invoice_number: string; due_date: string; balance_paise: number; status: string; fee_plan_id: string | null };
}

export type RecordPaymentMode = "hidden" | "loading" | "app" | "web";

export function useFinanceRecordPayment() {
  const { t } = useTranslation();
  const notify = useNotify();
  const qc = useQueryClient();
  const { permissions, web } = useFinance();
  const b12 = useBackendCapability("B12");
  const [target, setTarget] = useState<RecordPaymentTarget | null>(null);

  const mode: RecordPaymentMode = !permissions.canRecordPayment
    ? "hidden"
    : b12.status === "loading"
      ? "loading"
      : b12.status === "available"
        ? "app"
        : "web";

  const openWeb = useCallback(() => {
    void WebBrowser.openBrowserAsync(web.payments)
      .catch(() => notify.error(t("finance.webFailed")))
      // A payment recorded on the web shows up when the user comes back.
      .finally(() => void invalidateStaffDomains(qc, ["finance", "reports", "students"]));
  }, [notify, qc, t, web.payments]);

  /** Opens the sheet for a payable invoice (or the web hand-off). */
  const open = useCallback(
    (next: RecordPaymentTarget) => {
      if (mode === "web") {
        openWeb();
        return;
      }
      if (mode !== "app") return;
      if (!isPayableInvoice(next.invoice)) {
        notify.info(t("finance.record.notPayable"));
        return;
      }
      setTarget(next);
    },
    [mode, notify, openWeb, t],
  );

  const invoices = useMemo<PayableInvoice[]>(
    () =>
      target
        ? [
            {
              id: target.invoice.id,
              invoice_number: target.invoice.invoice_number,
              due_date: target.invoice.due_date,
              balance_paise: target.invoice.balance_paise,
              isOneOff: target.invoice.fee_plan_id === null,
            },
          ]
        : [],
    [target],
  );

  const sheet =
    mode === "app" || target ? (
      <RecordPaymentSheet
        isOpen={!!target}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setTarget(null);
            // The sheet refreshes `finance` + `students`; collections reports read invoices too.
            void invalidateStaffDomains(qc, ["reports"]);
          }
        }}
        studentId={target?.studentId ?? ""}
        studentName={target?.studentName ?? ""}
        invoices={invoices}
        canShareReceipt={permissions.canViewPayments}
        onContinueOnWeb={openWeb}
      />
    ) : null;

  return { mode, open, openWeb, sheet };
}
