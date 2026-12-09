/** Accountant Students tab: one invoice (`?id=`), read-only; the PDF is rendered on the device. */
import { AccountantInvoiceDetailRoute } from "@/features/finance/accountant/AccountantFinanceRoutes";

export default function AccountantStudentsInvoiceDetailRoute() {
  return <AccountantInvoiceDetailRoute tab="students" />;
}
