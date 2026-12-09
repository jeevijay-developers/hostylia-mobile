/** Accountant Payments tab: one payment (`?id=`), read-only; the receipt PDF is rendered on the device. */
import { AccountantPaymentDetailRoute } from "@/features/finance/accountant/AccountantFinanceRoutes";

export default function AccountantPaymentsPaymentDetailRoute() {
  return <AccountantPaymentDetailRoute tab="payments" />;
}
