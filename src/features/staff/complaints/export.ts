/**
 * Complaints CSV (web ComplaintsWorkspace `exportCsv`): every complaint
 * matching the current filters, with the web's 16 columns. An anonymous
 * complaint never carries the student (and, for a warden, never the room /
 * block: `complaintPlace`). Assignee names: staff can read only their own
 * profile, so the column says "You" or "Assigned" (web falls back to
 * "Assigned" for a name it can't resolve).
 */
import type { TFunction } from "i18next";

import type { Formatters } from "@/lib/format";
import { csvFileName, shareCsv, toCsv } from "@/lib/csv";

import { complaintPlace, complaintSlaVisual, type ComplaintFilters, type ComplaintsPermissions } from "./model";
import { fetchAllStaffComplaints } from "./queries";

export type ComplaintExportResult = { kind: "empty" } | { kind: "shared"; count: number };

export async function exportComplaintsCsv(opts: {
  propertyId: string;
  filters: ComplaintFilters;
  q: string;
  mineFor: string | null;
  userId: string | null;
  perms: ComplaintsPermissions;
  /** Property-clock formatters (raised / SLA / resolved times). */
  fmt: Formatters;
  /** The property's "YYYY-MM-DD" (file name). */
  today: string;
  t: TFunction;
}): Promise<ComplaintExportResult> {
  const { t, fmt, perms } = opts;
  const rows = await fetchAllStaffComplaints(opts.propertyId, opts.filters, opts.q, opts.mineFor);
  if (rows.length === 0) return { kind: "empty" };
  const at = (iso: string | null) => (iso ? fmt.dateTime(iso) : "");
  const now = Date.now();
  const headers = [
    t("staffComplaints.export.cols.number"),
    t("staffComplaints.export.cols.title"),
    t("staffComplaints.export.cols.description"),
    t("staffComplaints.export.cols.student"),
    t("staffComplaints.export.cols.admission"),
    t("staffComplaints.export.cols.room"),
    t("staffComplaints.export.cols.block"),
    t("staffComplaints.export.cols.category"),
    t("staffComplaints.export.cols.priority"),
    t("staffComplaints.export.cols.status"),
    t("staffComplaints.export.cols.assigned"),
    t("staffComplaints.export.cols.raised"),
    t("staffComplaints.export.cols.slaDue"),
    t("staffComplaints.export.cols.slaState"),
    t("staffComplaints.export.cols.resolved"),
    t("staffComplaints.export.cols.resolution"),
  ];
  const body = rows.map((c) => {
    const place = complaintPlace(perms, c);
    return [
      c.complaint_number,
      c.title,
      c.description,
      c.is_anonymous ? t("staffComplaints.export.anonymous") : (c.student_full_name ?? ""),
      c.is_anonymous ? "" : (c.student_admission_number ?? ""),
      place.room ?? "",
      place.block ?? "",
      c.category_name ?? "",
      t(`complaints.priority.${c.priority}`, { defaultValue: c.priority }),
      t(`complaints.status.${c.status}`, { defaultValue: c.status }),
      c.assigned_to
        ? c.assigned_to === opts.userId
          ? t("staffComplaints.export.you")
          : t("staffComplaints.export.assigned")
        : "",
      at(c.created_at),
      at(c.sla_due_at),
      complaintSlaVisual(c, t, now).label,
      at(c.resolved_at),
      c.resolution_summary ?? "",
    ];
  });
  await shareCsv(
    csvFileName("complaints", opts.today),
    toCsv(headers, body),
    t("staffComplaints.export.dialogTitle"),
  );
  return { kind: "shared", count: rows.length };
}
