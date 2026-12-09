/**
 * Shared classification of thrown errors for user-facing copy. Raw PostgREST,
 * Postgres, GoTrue or network messages are English internals: they go to
 * Sentry (`captureError`), never onto the screen (QA UX-1). Screens show an
 * en.json key chosen from the class of failure.
 */

const NETWORK_PATTERN = /network request failed|failed to fetch|network ?error|timed? ?out|aborted|load failed|offline/i;

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  return "";
}

/** True when the failure looks like no / lost connectivity (fetch, timeout, abort). */
export function isNetworkError(error: unknown): boolean {
  return NETWORK_PATTERN.test(errorText(error));
}

/** `common.offline` for a connectivity failure, otherwise `fallbackKey`. */
export function userErrorKey(error: unknown, fallbackKey: string): string {
  return isNetworkError(error) ? "common.offline" : fallbackKey;
}
