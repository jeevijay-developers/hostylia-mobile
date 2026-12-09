/**
 * Who is looking at a fees screen, and what they may do there.
 *
 * The invoice detail, payment history / receipts and receipt screens are one
 * implementation (`src/features/fees/screens`) used by two portals:
 * - Student: their own invoices (`invoices_student_read`, KYC-gated route),
 *   Pay with the `finance` edit permission (web canPay).
 * - Parent: the SELECTED linked child's invoices (`invoices_parent_read` =
 *   link + `can_view_finance`), Pay with the link's `can_pay_fees` and the
 *   child's KYC verified (web ParentPaymentsScreen), guardian payer (B17).
 *
 * Each portal builds its viewer (`useStudentFeesViewer`,
 * `useParentFeesViewer`) and the screens never branch on the role beyond
 * what is in here. Every read still filters by `studentId`, and RLS decides
 * what that id may return.
 */
import type { FeeDocumentOptions } from "./documents";
import type { FeesPayer } from "./components";
import type { CheckoutPrefill } from "./WebCheckoutModal";

export type PaymentsMode = "history" | "receipts";

export interface FeesViewer {
  payer: FeesPayer;
  /** students.id whose fees these are (null while unknown / not linked). */
  studentId: string | null;
  /** The student id is still resolving (student: own record; parent: never). */
  isStudentLoading: boolean;
  /** For the property's timezone (dates on the hostel's clock). */
  propertyId: string | null;
  /** Pay may be offered (where something is owed). */
  canPay: boolean;
  /** Pay rules still loading: neither Pay nor the "why not" note is shown yet. */
  isPayPending: boolean;
  /** Shown instead of Pay while something is owed and the viewer cannot pay. */
  payBlockedNote: string | null;
  prefill?: CheckoutPrefill;
  /** Receipt / invoice PDF options. */
  documents: FeeDocumentOptions;
  /** "Pay on the website" target when the native SDK is missing. */
  webFeesUrl: string;
  /** Not-found bodies in the viewer's voice ("…available to you" / "…one of Aarav's"). */
  copy: { invoiceNotFound: string; receiptNotFound: string };
  /** Navigation inside the portal's Fees tab Stack. */
  open: {
    invoice: (invoiceId: string) => void;
    receipt: (paymentId: string) => void;
    payments: (params: { mode: PaymentsMode; invoiceId?: string }) => void;
    /** Back target when there is no screen underneath (deep link). */
    feesTab: () => void;
  };
}
