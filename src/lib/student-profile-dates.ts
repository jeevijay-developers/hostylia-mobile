/** Local-calendar date helpers for student profile fields. Avoid UTC parsing. */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ACADEMIC_YEAR_RANGE = /^(\d{4})-(\d{2})$/;

export const DOB_MIN_AGE = 10;
export const DOB_MAX_AGE = 80;

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function parseIsoDate(iso: string): Date | null {
  const match = ISO_DATE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function addMonths(date: Date, count: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

export function yearsBetween(from: Date, to: Date): number {
  let years = to.getFullYear() - from.getFullYear();
  const monthDelta = to.getMonth() - from.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && to.getDate() < from.getDate())) {
    years -= 1;
  }
  return years;
}

export function dobBounds(today = new Date()): { min: Date; max: Date } {
  const max = startOfDay(today);
  const min = new Date(
    max.getFullYear() - DOB_MAX_AGE,
    max.getMonth(),
    max.getDate(),
  );
  return { min, max };
}

export type DobError = "invalid" | "future" | "tooYoung" | "tooOld";

export function validateDob(
  iso: string,
  today = new Date(),
): DobError | null {
  const date = parseIsoDate(iso);
  if (!date) return "invalid";
  const { min, max } = dobBounds(today);
  const day = startOfDay(date);
  if (day > max) return "future";
  if (day < min) return "tooOld";
  if (yearsBetween(day, max) < DOB_MIN_AGE) return "tooYoung";
  return null;
}

/** Indian hostel years like `2025-26`, or a calendar `YYYY`. */
export function isAcademicYear(value: string): boolean {
  const trimmed = value.trim();
  if (/^\d{4}$/.test(trimmed)) {
    const year = Number(trimmed);
    return year >= 2000 && year <= 2100;
  }
  const match = ACADEMIC_YEAR_RANGE.exec(trimmed);
  if (!match) return false;
  const start = Number(match[1]);
  const endTwo = Number(match[2]);
  if (start < 2000 || start > 2100) return false;
  return endTwo === (start + 1) % 100;
}

export function formatAcademicYear(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/** Academic year typically starts in July. */
export function academicYearOptions(
  now = new Date(),
): { value: string; label: string }[] {
  const currentStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const options: { value: string; label: string }[] = [];
  for (let start = currentStart - 6; start <= currentStart + 2; start += 1) {
    const label = formatAcademicYear(start);
    options.push({ value: label, label });
  }
  return options;
}

export function mergeAcademicYearOptions(
  current: string,
  now = new Date(),
): { value: string; label: string }[] {
  const options = academicYearOptions(now);
  const trimmed = current.trim();
  if (trimmed && isAcademicYear(trimmed) && !options.some((item) => item.value === trimmed)) {
    return [{ value: trimmed, label: trimmed }, ...options];
  }
  return options;
}

export type CalendarCell = {
  date: Date;
  inMonth: boolean;
};

/** Monday-first 6×7 grid for a visible month. */
export function calendarMonthGrid(month: Date): CalendarCell[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const weekday = first.getDay();
  const mondayOffset = weekday === 0 ? 6 : weekday - 1;
  const start = new Date(first);
  start.setDate(first.getDate() - mondayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return { date, inMonth: date.getMonth() === month.getMonth() };
  });
}

export function defaultDobVisibleMonth(value: string | null, today = new Date()): Date {
  const parsed = value ? parseIsoDate(value) : null;
  if (parsed) return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  return new Date(today.getFullYear() - 18, today.getMonth(), 1);
}
