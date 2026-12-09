/**
 * Hostel Admin property focus before opening a notification's target.
 *
 * A Hostel Admin's active property is client state (the admin shell's
 * property pill), not a workspace, and the admin's screens read the ACTIVE
 * property (e.g. useGatePass filters `property_id = scope.propertyId`). B23
 * sends admins rows from every property they cover (fallback
 * GATE_PASS_REQUESTED / LATE_ENTRY, GATE_PASS_ESCALATED, …), so a row for
 * property B opened while the admin is on property A would show "not found".
 *
 * This selects the row's property first (only when the admin can read it:
 * selectAdminPropertyFor checks the cached property list), then waits one
 * tick so the admin shell re-renders with it before the caller navigates.
 *
 * Shared by the inbox (app/notifications.tsx) and push taps (PushBindings),
 * the same rule as the web bell (NotificationBell sets usePropertyStore from
 * `n.property_id`), so all three entry points open the same thing.
 *
 * Returns true when the active property was switched.
 */
import type { QueryClient } from "@tanstack/react-query";

import { getWorkspaceState } from "@/features/auth/workspace-store";
import { selectAdminPropertyFor } from "@/features/shell/admin-property";

export async function focusNotificationProperty(
  queryClient: QueryClient,
  propertyId: string | null | undefined,
): Promise<boolean> {
  if (!propertyId) return false;
  const state = getWorkspaceState();
  if (state.status !== "ready" || !state.active) return false;
  const { role, tenantId } = state.active;
  if (role !== "HOSTEL_ADMIN" || !tenantId) return false;
  if (!selectAdminPropertyFor(queryClient, state.userId, tenantId, propertyId)) return false;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  return true;
}
