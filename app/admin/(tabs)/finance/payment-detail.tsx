/** Admin payment (`/admin/finance/payment-detail?id=`): receipt shared from the device (V17). */
import { useLocalSearchParams, useRouter } from "expo-router";

import { PaymentDetailScreen } from "@/features/finance/screens/PaymentDetailScreen";
import { adminStack } from "@/lib/routes";

export default function AdminPaymentDetailRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  return <PaymentDetailScreen paymentId={id ?? null} onBackFallback={() => router.replace(adminStack.financePayments)} />;
}
