/**
 * Outstanding dues summary shared by the student and parent Home screens:
 * open invoices (balance > 0, not VOID), their total in paise, how many are
 * overdue (OVERDUE, or due before the property's today) and the next due date.
 */
export type DuesInvoice = {
  id: string;
  status: string;
  due_date: string | null;
  balance_paise: number;
};

export function summariseDues(invoices: readonly DuesInvoice[], todayKey: string) {
  const outstanding = invoices.filter((i) => i.balance_paise > 0 && i.status !== "VOID");
  const total = outstanding.reduce((sum, i) => sum + i.balance_paise, 0);
  const overdue = outstanding.filter(
    (i) => i.status === "OVERDUE" || (i.due_date !== null && i.due_date < todayKey),
  ).length;
  const nextDue =
    outstanding
      .map((i) => i.due_date)
      .filter((d): d is string => d !== null)
      .sort()[0] ?? null;
  return { count: outstanding.length, total, overdue, nextDue };
}
