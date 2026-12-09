/** Admin invoices (`/admin/finance/invoices?status=`): the role-agnostic finance list. */
import { useLocalSearchParams } from "expo-router";

import { parseInvoiceStatusFilter } from "@/features/finance/model";
import { InvoicesScreen } from "@/features/finance/screens/InvoicesScreen";

export default function AdminInvoicesRoute() {
  const params = useLocalSearchParams<{ status?: string | string[] }>();
  const raw = Array.isArray(params.status) ? params.status[0] : params.status;
  return <InvoicesScreen initialStatus={parseInvoiceStatusFilter(raw)} />;
}
