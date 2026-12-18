/**
 * Student payment history and receipts (Phase 2; web PaymentHistorySheet),
 * pushed inside the Fees tab Stack:
 * `/student/fees/payments?mode=history|receipts[&invoiceId=<uuid>]`.
 *
 * The screen is the shared `PaymentsView` (also the Parent Fees payments
 * list) with the student's own viewer.
 */
import { PaymentsView } from "@/features/fees/screens/PaymentsView";
import { useStudentFeesViewer } from "@/features/fees/student-viewer";
import { StudentKycGate } from "@/features/student/kyc/components";

function StudentPaymentsScreen() {
  const viewer = useStudentFeesViewer();
  return <PaymentsView viewer={viewer} isGlassGround />;
}

export default function StudentPaymentsRoute() {
  return (
    <StudentKycGate>
      <StudentPaymentsScreen />
    </StudentKycGate>
  );
}
