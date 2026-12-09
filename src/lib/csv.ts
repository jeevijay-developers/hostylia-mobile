/**
 * CSV export for the phone (web src/lib/csv-export.ts `downloadCsv`): the web
 * builds the file in the browser and downloads it; the phone writes it to a
 * private cache folder and opens the system share sheet (Save to Files,
 * Drive, WhatsApp, mail …).
 *
 * Cells follow web csvCell: text starting with = + - @ (or a tab / CR) is
 * prefixed with an apostrophe so a spreadsheet never runs it as a formula,
 * and cells with a comma, quote or line break are quoted. A UTF-8 byte order
 * mark is added so Excel opens non-ASCII names (typed in any script) correctly.
 *
 * The file stays in the cache until the next export or sign-out
 * (`clearExportedCsvFiles`): deleting it right after `shareAsync` would break
 * Android receivers that read the file after the sheet closes.
 */
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

const EXPORT_DIR_NAME = "csv-export";

export type CsvCell = string | number | boolean | null | undefined;

/** Web csvCell (formula-injection guard + RFC 4180 quoting). */
export function csvCell(value: CsvCell): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

/** `complaints-my-hostel-2026-12-07.csv`: lowercase, safe characters only. */
export function csvFileName(...parts: Array<string | null | undefined>): string {
  const base = parts
    .filter((p): p is string => !!p && p.trim().length > 0)
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${base || "export"}.csv`;
}

function exportDir(): Directory {
  return new Directory(Paths.cache, EXPORT_DIR_NAME);
}

/** Deletes every exported file. Never throws (called before each export and on sign-out). */
export function clearExportedCsvFiles(): void {
  try {
    const dir = exportDir();
    if (dir.exists) dir.delete();
  } catch {
    // best effort: the OS may also purge the cache
  }
}

export class CsvShareError extends Error {
  readonly reason: "unavailable" | "write";
  constructor(reason: "unavailable" | "write", cause?: string) {
    super(cause ?? reason);
    this.name = "CsvShareError";
    this.reason = reason;
  }
}

/** Writes `csv` as `fileName` and opens the share sheet. */
export async function shareCsv(fileName: string, csv: string, dialogTitle: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new CsvShareError("unavailable");
  clearExportedCsvFiles();
  let file: File;
  try {
    const dir = exportDir();
    dir.create({ intermediates: true, idempotent: true });
    file = new File(dir, fileName);
    file.create({ overwrite: true });
    file.write(`﻿${csv}`);
  } catch (e) {
    clearExportedCsvFiles();
    throw new CsvShareError("write", e instanceof Error ? e.message : undefined);
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: "text/csv",
    UTI: "public.comma-separated-values-text",
    dialogTitle,
  });
}
