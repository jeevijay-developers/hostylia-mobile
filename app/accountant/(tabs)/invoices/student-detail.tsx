/** Accountant Invoices tab: one resident's finance view (`?id=&name=`), read-only (S3: finance fields only). */
import { AccountantStudentDetailRoute } from "@/features/finance/accountant/AccountantFinanceRoutes";

export default function AccountantInvoicesStudentDetailRoute() {
  return <AccountantStudentDetailRoute tab="invoices" />;
}
