/**
 * Day-roster CSV (web AttendanceWorkspace `exportCsv`, Hostel Admin only:
 * attendance-access.ts gives a Warden no roster export, their attendance
 * export is the monthly summary under Reports). Same 10 columns as web, for
 * the rows the roster currently shows (the day, the status chip, search and
 * block / floor / room filters: web sends the same filters to the server).
 * "Marked at" is the property-clock time of the saved mark when it is the
 * shown status (web: blank when leave / out-pass overrides it).
 */
import type { TFunction } from "i18next";

import { csvFileName, shareCsv, toCsv } from "@/lib/csv";
import { formatInProperty } from "@/lib/property-time";

import type { DayRow } from "./model";

export type AttendanceExportResult = { kind: "empty" } | { kind: "shared"; count: number };

export async function exportAttendanceCsv(opts: {
  rows: readonly DayRow[];
  /** The roster day ("YYYY-MM-DD", property calendar). */
  date: string;
  tz: string | null;
  locale: string;
  t: TFunction;
}): Promise<AttendanceExportResult> {
  const { rows, t } = opts;
  if (rows.length === 0) return { kind: "empty" };
  const headers = [
    "#",
    t("staffAttendance.export.cols.student"),
    t("staffAttendance.export.cols.admission"),
    t("staffAttendance.export.cols.room"),
    t("staffAttendance.export.cols.bed"),
    t("staffAttendance.export.cols.block"),
    t("staffAttendance.export.cols.floor"),
    t("staffAttendance.export.cols.status"),
    t("staffAttendance.export.cols.markedAt"),
    t("staffAttendance.export.cols.remark"),
  ];
  const body = rows.map((r, i) => {
    const isShownMark = !!r.mark && r.mark.status === r.status;
    return [
      i + 1,
      r.fullName,
      r.admissionNumber,
      r.stay?.room ?? "",
      r.stay?.bed ?? "",
      r.stay?.block ?? "",
      r.stay?.floor ?? "",
      t(`staffAttendance.status.${r.status}`),
      isShownMark && r.mark ? formatInProperty(r.mark.marked_at, opts.tz, { hour: "numeric", minute: "2-digit" }, opts.locale) : "",
      r.mark?.notes ?? "",
    ];
  });
  await shareCsv(csvFileName("attendance", opts.date), toCsv(headers, body), t("staffAttendance.export.dialogTitle"));
  return { kind: "shared", count: rows.length };
}
