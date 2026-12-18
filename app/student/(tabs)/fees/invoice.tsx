/**
 * Student invoice detail (Phase 2; web FeeDetailsSheet + the invoice row's
 * Pay / Receipt / Invoice PDF actions), pushed inside the Fees tab Stack:
 * `/student/fees/invoice?id=<invoice uuid>`.
 *
 * The screen is the shared `InvoiceDetailView` (also the Parent Fees
 * invoice) with the student's own viewer: own invoice only, Pay with the
 * `finance` edit permission, checkout prefilled with the student's details.
 */
import { useLocalSearchParams } from "expo-router";

import { InvoiceDetailView } from "@/features/fees/screens/InvoiceDetailView";
import { useStudentFeesViewer } from "@/features/fees/student-viewer";
import { StudentKycGate } from "@/features/student/kyc/components";

function StudentInvoiceDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const viewer = useStudentFeesViewer();
  return <InvoiceDetailView viewer={viewer} invoiceId={typeof params.id === "string" ? params.id : null} isGlassGround />;
}

/** Web gates fees until KYC is verified: the screen never mounts before. */
export default function StudentInvoiceDetailRoute() {
  return (
    <StudentKycGate>
      <StudentInvoiceDetailScreen />
    </StudentKycGate>
  );
}
