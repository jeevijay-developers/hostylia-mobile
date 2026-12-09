/**
 * Staff attendance writes, the same paths web uses with the caller's JWT:
 *
 * - Save: `bulkMarkAttendance` (src/lib/warden-mutations.ts, the port of web
 *   operations.functions.ts): DAILY session, only the changed rows, remark
 *   required for Absent / Late, approved-leave students re-checked and dropped
 *   (one property+date leave read, filtered on the device: no 414 on a large
 *   roster), upserts in chunks of 1000. Never optimistic: the roster refetches
 *   after the server answered.
 * - Clear: a plain `attendance` delete by id (web useClearAttendance); RLS
 *   (can_delete_attendance per block) silently skips rows the caller may not
 *   delete, so the deleted ids are counted. Ids go in chunks so the URL stays
 *   short.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { bulkMarkAttendance } from "@/lib/warden-mutations";

import { invalidateStaffDomains } from "../keys";
import type { SaveEntry } from "./model";

const CLEAR_CHUNK = 100;

/** Error codes the screen translates (`staffAttendance.errors.<code>`). */
export type AttendanceWriteCode = "offline" | "leaveConflict" | "forbidden" | "remarkRequired" | "generic";

export class AttendanceWriteError extends Error {
  readonly code: AttendanceWriteCode;
  constructor(code: AttendanceWriteCode, message: string) {
    super(message);
    this.name = "AttendanceWriteError";
    this.code = code;
  }
}

function classify(e: unknown): AttendanceWriteError {
  const message = e instanceof Error ? e.message : String(e);
  const lower = message.toLowerCase();
  let code: AttendanceWriteCode = "generic";
  if (lower.includes("network request failed") || lower.includes("failed to fetch") || lower.includes("network error")) {
    code = "offline";
  } else if (lower.includes("leave")) {
    code = "leaveConflict";
  } else if (lower.includes("row-level security") || lower.includes("permission denied") || lower.includes("not authorized")) {
    code = "forbidden";
  } else if (lower.includes("remark is required")) {
    code = "remarkRequired";
  }
  return new AttendanceWriteError(code, message);
}

/** Refresh every staff read of attendance (+ the legacy keys Reports still uses). */
function invalidateAttendance(qc: ReturnType<typeof useQueryClient>) {
  void invalidateStaffDomains(qc, ["attendance", "leave", "out-pass"]);
  void qc.invalidateQueries({ queryKey: ["attendance"] });
}

export function useSaveAttendance(scope: { tenantId: string | null; propertyId: string | null }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ date, entries }: { date: string; entries: readonly SaveEntry[] }) => {
      const { tenantId, propertyId } = scope;
      if (!tenantId || !propertyId) throw new AttendanceWriteError("generic", "Property not resolved");
      try {
        const { data } = await supabase.auth.getSession();
        const userId = data.session?.user.id;
        if (!userId) throw new Error("Not signed in");
        const res = await bulkMarkAttendance({
          property_id: propertyId,
          attendance_date: date,
          session: "DAILY",
          tenant_id: tenantId,
          marked_by: userId,
          entries: entries.map(({ student_id, status, notes, block_id }) => ({ student_id, status, notes, block_id })),
        });
        return { written: res.inserted, skipped: res.skipped_on_leave, requested: entries.length };
      } catch (e) {
        throw classify(e);
      }
    },
    onSettled: () => invalidateAttendance(qc),
  });
}

export function useClearAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (markIds: readonly string[]): Promise<number> => {
      let deleted = 0;
      try {
        for (let i = 0; i < markIds.length; i += CLEAR_CHUNK) {
          const { data, error } = await supabase
            .from("attendance")
            .delete()
            .in("id", markIds.slice(i, i + CLEAR_CHUNK))
            .select("id");
          if (error) throw new Error(error.message);
          deleted += data?.length ?? 0;
        }
      } catch (e) {
        throw classify(e);
      }
      return deleted;
    },
    onSettled: () => invalidateAttendance(qc),
  });
}
