/** Admin invoice (`/admin/finance/invoice-detail?id=`): from the lists and FEE_* notifications. */
import { useLocalSearchParams, useRouter } from "expo-router";

import { InvoiceDetailScreen } from "@/features/finance/screens/InvoiceDetailScreen";
import { adminStack } from "@/lib/routes";

export default function AdminInvoiceDetailRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  return <InvoiceDetailScreen invoiceId={id ?? null} onBackFallback={() => router.replace(adminStack.financeInvoices)} />;
}
