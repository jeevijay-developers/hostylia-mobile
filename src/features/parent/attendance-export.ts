/**
 * Parent monthly attendance CSV (web ParentAttendanceScreen ExportButton,
 * `DAILY_CSV`: Date, Session, Status, Notes). Built on the phone from the
 * month's records the screen already read for the SELECTED linked child
 * (RLS `att_parent_read`, `can_view_attendance`), written to the private
 * cache and handed to the share sheet (src/lib/csv.ts: formula-injection
 * guard, BOM so Excel opens non-ASCII names correctly).
 *
 * Same four columns as web plus the weekday, in the app language; rows run
 * oldest day first (a register), sessions Morning → Daily → Evening. The
 * date stays ISO (YYYY-MM-DD, the hostel's calendar day) so spreadsheets
 * sort it correctly.
 */
import type { TFunction } from "i18next";

import { attendanceVisual, sessionKey, type AttendanceRecord } from "@/features/attendance/model";
import { csvFileName, shareCsv, toCsv } from "@/lib/csv";
import { formatInProperty } from "@/lib/property-time";

export type ChildAttendanceExportResult = { kind: "empty" } | { kind: "shared"; count: number };

const SESSION_ORDER: Record<string, number> = { MORNING: 0, DAILY: 1, EVENING: 2 };

/** Oldest day first, then session order (unknown sessions last, by name). */
export function sortForRegister(records: readonly AttendanceRecord[]): AttendanceRecord[] {
  return [...records].sort((a, b) => {
    if (a.attendance_date !== b.attendance_date) return a.attendance_date < b.attendance_date ? -1 : 1;
    const sa = SESSION_ORDER[a.session] ?? 9;
    const sb = SESSION_ORDER[b.session] ?? 9;
    if (sa !== sb) return sa - sb;
    return a.session.localeCompare(b.session);
  });
}

export async function exportChildAttendanceCsv(opts: {
  records: readonly AttendanceRecord[];
  /** "YYYY-MM" on the hostel's calendar. */
  month: string;
  /** Used in the file name only when it has safe characters (admission number). */
  fileTag: string | null;
  /** Share sheet title. */
  dialogTitle: string;
  locale: string;
  t: TFunction;
}): Promise<ChildAttendanceExportResult> {
  const { t } = opts;
  if (opts.records.length === 0) return { kind: "empty" };
  const headers = [
    t("parentAttendance.export.cols.date"),
    t("parentAttendance.export.cols.day"),
    t("parentAttendance.export.cols.session"),
    t("parentAttendance.export.cols.status"),
    t("parentAttendance.export.cols.notes"),
  ];
  const body = sortForRegister(opts.records).map((r) => {
    const session = sessionKey(r.session);
    return [
      r.attendance_date,
      formatInProperty(r.attendance_date, null, { weekday: "short" }, opts.locale),
      session ? t(session) : r.session,
      t(attendanceVisual(r.status).labelKey),
      r.notes ?? "",
    ];
  });
  await shareCsv(csvFileName("attendance", opts.fileTag, opts.month), toCsv(headers, body), opts.dialogTitle);
  return { kind: "shared", count: body.length };
}
