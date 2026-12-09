/**
 * The Operations hub's unresolved-complaint count, shared by the hub's
 * Complaints chip and the admin Operations tab badge (web nav-badges
 * "complaints"). One hook, one query key, so the badge costs no extra read
 * once the hub is open.
 */
import { useMemo } from "react";

import { NO_COUNT_FILTERS, weekStartIso } from "@/features/staff/complaints/model";
import { useComplaintTabCounts } from "@/features/staff/complaints/queries";
import { useStaffToday } from "@/features/staff/shared/today";
import { useNow } from "@/hooks/use-now";

export function useOperationsComplaintCounts({ tenantId, propertyId }: { tenantId: string | null; propertyId: string | null }) {
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const resolvedSince = useMemo(() => weekStartIso(day.tz, new Date(now)), [day.tz, now]);
  return useComplaintTabCounts({ tenantId, propertyId }, NO_COUNT_FILTERS, resolvedSince, day.isReady);
}
