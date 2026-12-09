/**
 * Bed status change (web setBedStatus → `fn_set_bed_status`, called with the
 * caller's own JWT exactly as web's server function does). The RPC owns every
 * rule: permission (fn_can_manage_bed_status: admin, or a warden with
 * rooms_beds_edit in the bed's block), no open allocation, valid transitions,
 * reason / date (trg_beds_guard_status), row lock and the audit log. The app
 * only validates early (web bedStatusChangeSchema). No optimistic update:
 * the vacancy and occupancy reads refresh after the server answers.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { invalidateStaffDomains } from "../keys";
import type { ManualBedStatus } from "./model";

export type BedStatusErrorKey = "noPermission" | "already" | "notFound" | "generic";

export class BedStatusError extends Error {
  readonly key: BedStatusErrorKey;
  constructor(key: BedStatusErrorKey, cause?: string) {
    super(cause ?? key);
    this.name = "BedStatusError";
    this.key = key;
  }
}

function toBedStatusError(error: { code?: string; message: string }): BedStatusError {
  switch (error.code) {
    case "42501":
      return new BedStatusError("noPermission", error.message);
    case "55000":
      return new BedStatusError("already", error.message);
    case "P0002":
      return new BedStatusError("notFound", error.message);
    default:
      return new BedStatusError("generic", error.message);
  }
}

export interface SetBedStatusInput {
  bedId: string;
  status: ManualBedStatus;
  /** Required for MAINTENANCE / BLOCKED. */
  reason?: string;
  /** "YYYY-MM-DD", MAINTENANCE only. */
  maintenanceUntil?: string;
}

export function useSetBedStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SetBedStatusInput) => {
      const { error } = await supabase.rpc("fn_set_bed_status", {
        p_bed_id: input.bedId,
        p_new_status: input.status,
        p_reason: input.status === "VACANT" ? undefined : input.reason?.trim() || undefined,
        p_maintenance_until: input.status === "MAINTENANCE" ? input.maintenanceUntil || undefined : undefined,
      });
      if (error) throw toBedStatusError(error);
    },
    onSettled: () => invalidateStaffDomains(qc, ["vacancy", "reports"]),
  });
}
