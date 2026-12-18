/**
 * Value conversions shared by the native date / time pickers (`DateField`,
 * `TimeField` and the glass pickers in `glass/GlassPickers.tsx`).
 *
 * Calendar-day keys ("YYYY-MM-DD") map to and from a LOCAL Date, so the
 * device timezone can never move the chosen day. Wall-clock times ("HH:MM",
 * 24 h) map to a Date on a fixed day with those local hours / minutes.
 */

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** "HH:MM", 24 h. */
export const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "YYYY-MM-DD" → a local Date at `hour:minute` (today when the key is malformed). */
export function dateKeyToLocalDate(key: string, hour: number, minute = 0): Date {
  const m = DATE_KEY.exec(key);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, minute, 0, 0);
}

/** Local Date → "YYYY-MM-DD". */
export function localDateToKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "HH:MM" (or `fallback` when empty / malformed) → a Date with those local hours / minutes. */
export function hhmmToDate(value: string, fallback: string): Date {
  const m = HHMM.exec(value) ?? HHMM.exec(fallback);
  return new Date(2000, 0, 1, Number(m?.[1] ?? 8), Number(m?.[2] ?? 0));
}

/** Date → "HH:MM" (local hours / minutes). */
export function dateToHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
