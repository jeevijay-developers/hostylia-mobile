/** Accountant Students tab: one payment (`?id=`), read-only; the receipt is rendered on the device. */
import { AccountantPaymentDetailRoute } from "@/features/finance/accountant/AccountantFinanceRoutes";

export default function AccountantStudentsPaymentDetailRoute() {
  return <AccountantPaymentDetailRoute tab="students" />;
}
