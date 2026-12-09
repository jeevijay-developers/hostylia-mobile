/**
 * Accountant Refunds (`/accountant/refunds?view=`, web /accountant/refunds,
 * `refunds`): Pending · History, read-only (no approve / reject: the Hostel
 * Admin decides, maker-checker server-side). Tap opens the refund with its
 * status timeline.
 */
import { useLocalSearchParams } from "expo-router";

import { AccountantRefundsScreen, parseRefundQueueView } from "@/features/finance/accountant/AccountantRefundsScreen";

export default function AccountantRefundsRoute() {
  const params = useLocalSearchParams<{ view?: string | string[] }>();
  return <AccountantRefundsScreen initialView={parseRefundQueueView(params.view)} />;
}
