/**
 * Student payment / receipt detail (Phase 2; web PaymentHistorySheet item +
 * finance-pdf `downloadReceiptPdf`), pushed inside the Fees tab Stack:
 * `/student/fees/receipt?id=<payment uuid>`.
 *
 * The screen is the shared `ReceiptView` (also the Parent Fees receipt) with
 * the student's own viewer: own payment only, PDF rendered on the device.
 */
import { useLocalSearchParams } from "expo-router";

import { ReceiptView } from "@/features/fees/screens/ReceiptView";
import { useStudentFeesViewer } from "@/features/fees/student-viewer";
import { StudentKycGate } from "@/features/student/kyc/components";

function StudentReceiptScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const viewer = useStudentFeesViewer();
  return <ReceiptView viewer={viewer} paymentId={typeof params.id === "string" ? params.id : null} isGlassGround />;
}

export default function StudentReceiptRoute() {
  return (
    <StudentKycGate>
      <StudentReceiptScreen />
    </StudentKycGate>
  );
}
