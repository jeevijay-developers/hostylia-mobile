/**
 * Accountant Students (`/accountant/students`, `?filter=`): the assigned
 * property's students with what they owe, read-only and finance-only (S3).
 */
import { AccountantStudentsScreen } from "@/features/finance/accountant/AccountantStudentsScreen";

export default function AccountantStudentsRoute() {
  return <AccountantStudentsScreen />;
}
