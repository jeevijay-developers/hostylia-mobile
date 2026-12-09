/** Accountant Invoices tab: one refund (`?id=`) with its status timeline; no approve / reject. */
import { AccountantRefundDetailRoute } from "@/features/finance/accountant/AccountantFinanceRoutes";

export default function AccountantInvoicesRefundDetailRoute() {
  return <AccountantRefundDetailRoute tab="invoices" />;
}
