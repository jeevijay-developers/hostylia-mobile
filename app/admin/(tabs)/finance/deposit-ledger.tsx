/** Admin deposit ledger (`/admin/finance/deposit-ledger?studentId=`): resident picker or one ledger. */
import { useLocalSearchParams } from "expo-router";

import { DepositLedgerScreen } from "@/features/finance/screens/DepositLedgerScreen";

export default function AdminDepositLedgerRoute() {
  const params = useLocalSearchParams<{ studentId?: string | string[] }>();
  const raw = Array.isArray(params.studentId) ? params.studentId[0] : params.studentId;
  return <DepositLedgerScreen studentId={raw ?? null} />;
}
