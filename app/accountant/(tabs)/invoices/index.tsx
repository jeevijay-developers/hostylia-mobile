/**
 * Accountant Invoices (`/accountant/invoices`, web /accountant/invoices,
 * `invoices_view`): the role-agnostic finance list, read-only: search
 * (invoice number or resident), status, issue period and sort. Creating,
 * editing and voiding stay with the Hostel Admin on the web. `?status=`
 * (Dashboard KPIs) and `?q=` (FEE_OVERDUE carries the invoice number)
 * preset the list; the screen re-keys on them.
 */
import { useLocalSearchParams } from "expo-router";

import { AccountantNoAccess } from "@/features/finance/accountant/AccountantFinanceRoutes";
import { useFinance } from "@/features/finance/context";
import { parseInvoiceStatusFilter } from "@/features/finance/model";
import { InvoicesScreen } from "@/features/finance/screens/InvoicesScreen";

export default function AccountantInvoicesRoute() {
  const { permissions } = useFinance();
  const params = useLocalSearchParams<{ status?: string | string[]; q?: string | string[] }>();
  const status = Array.isArray(params.status) ? params.status[0] : params.status;
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  if (!permissions.canViewInvoices) return <AccountantNoAccess />;
  return <InvoicesScreen initialStatus={parseInvoiceStatusFilter(status)} initialSearch={q ?? ""} />;
}
