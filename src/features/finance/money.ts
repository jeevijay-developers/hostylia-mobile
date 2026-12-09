/**
 * Shared finance display helpers (role-agnostic: admin and accountant finance
 * read views). Money stays integer paise everywhere; these only format.
 */
import i18n from "i18next";

/**
 * The crore / lakh / thousand suffixes (`finance.compact.*` in en.json:
 * "Cr" / "L" / "K"), read from the app's i18next instance so every caller
 * (tiles, captions, chart axes) uses the same copy without threading `t`.
 */
function compactSuffix(unit: "crore" | "lakh" | "thousand"): string {
  const fallback = unit === "crore" ? "Cr" : unit === "lakh" ? "L" : "K";
  if (!i18n.isInitialized) return fallback;
  const key = `finance.compact.${unit}`;
  const value = i18n.t(key);
  return typeof value === "string" && value.length > 0 && value !== key ? value : fallback;
}

/**
 * Port of web `formatInrCompact` (src/lib/finance.ts): ₹1.25Cr / ₹12.48L /
 * ₹8.5K / ₹640, the Indian lakh/crore scale used on the web dashboard. Use it
 * where space is tight (KPI tiles, chart axes) and always pair it with the
 * exact `fmt.money(paise)` in the accessibility label.
 */
export function formatInrCompact(
  paise: number | null | undefined,
  { symbol = true }: { symbol?: boolean } = {},
): string {
  const rupees = (typeof paise === "number" && Number.isFinite(paise) ? paise : 0) / 100;
  const abs = Math.abs(rupees);
  const trim = (n: number, digits: number) =>
    n.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1");
  let out: string;
  if (abs >= 1e7) out = `${trim(rupees / 1e7, 2)}${compactSuffix("crore")}`;
  else if (abs >= 1e5) out = `${trim(rupees / 1e5, 2)}${compactSuffix("lakh")}`;
  else if (abs >= 1e3) out = `${trim(rupees / 1e3, 1)}${compactSuffix("thousand")}`;
  else out = trim(rupees, 0);
  return symbol ? `₹${out}` : out;
}

/** Left padding of a chart whose y-axis labels use `formatInrCompact` ("₹12.5L"). */
export const COMPACT_AXIS_PAD_LEFT = 40;

/** Signed text for a change ("+14", "-3", "0"), as web `signed()`. */
export function signedNumber(n: number, unit = ""): string {
  return `${n > 0 ? "+" : ""}${n}${unit}`;
}
