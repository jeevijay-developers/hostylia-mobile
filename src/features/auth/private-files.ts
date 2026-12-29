/**
 * Private on-device state that must not outlive a user or a workspace:
 * - files copied into the app cache for sharing / viewing (complaint photos,
 *   the Android KYC identity-document copy, receipt / invoice PDFs, exported
 *   finance CSVs);
 * - unresolved cash-payment idempotency keys.
 *
 * Run on EVERY sign-out (explicit logout, and a revoked / expired session via
 * SessionGuard) and on every workspace switch. Each step is best effort and
 * never throws.
 */
import { clearSharedComplaintFiles } from "@/features/complaints/share";
import { clearFeeDocumentFiles } from "@/features/fees/document-files";
import { clearKycViewFiles } from "@/features/staff/kyc/open-file";
import { resetPaymentIntents } from "@/features/staff/students/payment-intents";
import { clearExportedCsvFiles } from "@/lib/csv";

export function clearPrivateDeviceState(): void {
  clearSharedComplaintFiles();
  clearKycViewFiles();
  clearFeeDocumentFiles();
  clearExportedCsvFiles();
  resetPaymentIntents();
}
