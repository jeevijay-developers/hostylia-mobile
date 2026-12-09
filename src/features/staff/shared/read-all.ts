/**
 * Every page of a PostgREST read (web readAll): the first page carries the
 * exact count, the rest load in parallel. Supabase caps one response at
 * `max-rows` (1000), so any read that must see a whole property-day (marks,
 * roster) goes through here instead of a single unpaged select.
 *
 * `limit` bounds what a phone may pull: above it the read refuses with
 * `TooManyRowsError` (the screen hands off to web) instead of loading
 * thousands of rows onto the device.
 */
const PAGE = 1000;
/** Default safety cap (web MAX_ROWS). */
const MAX_ROWS = 60_000;

type PageResult = PromiseLike<{ data: unknown[] | null; error: { message: string } | null; count: number | null }>;

export class TooManyRowsError extends Error {
  readonly count: number;
  readonly limit: number;

  constructor(count: number, limit: number) {
    super(`Too many rows for this device (${count} > ${limit})`);
    this.name = "TooManyRowsError";
    this.count = count;
    this.limit = limit;
  }
}

export async function readAll(
  build: (from: number, to: number, withCount: boolean) => PageResult,
  options: { limit?: number } = {},
): Promise<unknown[]> {
  const first = await build(0, PAGE - 1, true);
  if (first.error) throw new Error(first.error.message);
  const rows = [...(first.data ?? [])];
  const count = first.count ?? rows.length;
  if (options.limit !== undefined && count > options.limit) throw new TooManyRowsError(count, options.limit);
  const total = Math.min(count, MAX_ROWS);
  const rest: PageResult[] = [];
  for (let from = PAGE; from < total; from += PAGE) rest.push(build(from, from + PAGE - 1, false));
  for (const r of await Promise.all(rest)) {
    if (r.error) throw new Error(r.error.message);
    rows.push(...(r.data ?? []));
  }
  return rows;
}
