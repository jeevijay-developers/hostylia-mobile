/**
 * Hostel Admin Operations tab root (`/admin/operations?segment=…`): thin
 * wrapper over the admin Operations hub (src/features/admin/operations).
 */
import { OperationsHubScreen } from "@/features/admin/operations/OperationsHubScreen";

export default function AdminOperationsRoute() {
  return <OperationsHubScreen />;
}
