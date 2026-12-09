/**
 * Student names on finance rows for a finance-only Accountant (S3 / B25).
 *
 * Since B25 an Accountant without a student key reads no `students` rows, so PostgREST embeds such as
 * `payments.select("…, students(full_name, admission_number)")` come back `null` for them. Each finance
 * query keeps its embed (Hostel Admins and Wardens still get it straight from RLS, so they never pay for
 * an extra call) and then fills the rows whose embed is missing from `fn_student_finance_labels`, the
 * accountant-safe finance identity (name, admission number, stay; never contact details).
 *
 * Before B25 is deployed the embed works for everyone (the old policy is still there) and the RPC is
 * missing: `NotDeployedError` is treated as "no labels", which is exactly the old behaviour.
 * Web does the same in src/lib/student-finance-directory.ts (`fillStudentEmbeds`).
 */
import { fetchStudentFinanceLabels, isNotDeployedError, type StudentFinanceLabel } from "@/lib/db.pending";

const CHUNK = 500;

/** Labels by student id for the ids given (duplicates / nulls ignored). Missing ids = not visible. */
export async function studentLabelMap(
  ids: Iterable<string | null | undefined>,
): Promise<Map<string, StudentFinanceLabel>> {
  const unique = Array.from(new Set(Array.from(ids).filter((v): v is string => !!v)));
  const out = new Map<string, StudentFinanceLabel>();
  try {
    for (let i = 0; i < unique.length; i += CHUNK) {
      for (const label of await fetchStudentFinanceLabels(unique.slice(i, i + CHUNK))) {
        out.set(label.studentId, label);
      }
    }
  } catch (e) {
    if (!isNotDeployedError(e)) throw e;
  }
  return out;
}

/**
 * Rows with a `null` `students` embed get one built from the finance label (`toEmbed`); rows that
 * already have it are returned unchanged. Order and length are preserved.
 */
export async function fillStudentEmbeds<R extends { student_id: string | null; students: unknown }>(
  rows: readonly R[],
  toEmbed: (label: StudentFinanceLabel) => NonNullable<R["students"]>,
): Promise<R[]> {
  const missing = rows.filter((r) => !r.students && r.student_id).map((r) => r.student_id);
  if (missing.length === 0) return [...rows];
  const labels = await studentLabelMap(missing);
  return rows.map((r) => {
    if (r.students || !r.student_id) return r;
    const label = labels.get(r.student_id);
    return label ? { ...r, students: toEmbed(label) } : r;
  });
}

/** `{ full_name }`. */
export const nameEmbed = (l: StudentFinanceLabel) => ({ full_name: l.fullName });

/** `{ full_name, admission_number }` (the most common finance embed). */
export const nameAndAdmissionEmbed = (l: StudentFinanceLabel) => ({
  full_name: l.fullName,
  admission_number: l.admissionNumber,
});
