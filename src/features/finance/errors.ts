/**
 * Finance read / export failures → localized copy. Raw PostgREST, Postgres or
 * network messages ("permission denied for table invoices", "TypeError:
 * Network request failed") are English internals: they go to Sentry, never
 * onto the screen.
 *
 * Finance queries rethrow `new Error(error.message)` (and PostgrestError
 * objects may carry `code`), so classification reads both the code and the
 * message text.
 */
import { isNetworkError } from "@/lib/errors";
import { captureError } from "@/lib/sentry";

const NO_ACCESS_PATTERN = /permission denied|row-level security|not authori[sz]ed|forbidden|jwt|42501|pgrst301/i;

function errorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  return "";
}

/** The i18n key describing why a finance read failed. */
export function financeErrorKey(error: unknown): string {
  const code = errorCode(error);
  if (code === "42501" || code === "PGRST301") return "finance.noAccessError";
  if (isNetworkError(error)) return "common.offline";
  const message = errorMessage(error);
  if (NO_ACCESS_PATTERN.test(message)) return "finance.noAccessError";
  return "finance.loadErrorBody";
}

/** Sends the raw failure to Sentry (when enabled) with the screen it came from. */
export function reportFinanceError(error: unknown, where: string): void {
  if (financeErrorKey(error) === "common.offline") return;
  captureError(error, { where });
}
