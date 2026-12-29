/**
 * On-device receipt / invoice PDFs (expo-print), one at a time (web
 * useDownloader); errors become a toast. `options` (FeeDocumentOptions): the
 * accountant's PDFs leave out the resident's contact details (V2-PLAN S3).
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useNotify } from "@/design";

import { FeeDocumentError, shareInvoicePdf, shareReceiptPdf, type FeeDocumentOptions } from "./documents";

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
      const code = e instanceof FeeDocumentError ? e.code : "share";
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
