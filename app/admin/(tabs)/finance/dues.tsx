/** Admin outstanding dues (`/admin/finance/dues?pick=1`): `pick` chooses an invoice to record cash against. */
import { useLocalSearchParams } from "expo-router";

import { DuesScreen } from "@/features/finance/screens/DuesScreen";

export default function AdminDuesRoute() {
  const params = useLocalSearchParams<{ pick?: string | string[] }>();
  const raw = Array.isArray(params.pick) ? params.pick[0] : params.pick;
  return <DuesScreen initialPick={raw === "1"} />;
}
