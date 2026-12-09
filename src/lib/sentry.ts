/**
 * Crash and error reporting (V2-PLAN V16). Sentry only; no product analytics.
 *
 * - No-op when EXPO_PUBLIC_SENTRY_DSN is unset (local dev, forks, CI).
 * - Environment from EXPO_PUBLIC_APP_ENV (development | preview | production).
 * - Release `<applicationId>@<version>+<build>` and dist `<build>` from
 *   expo-application, matching what the Sentry Expo plugin uploads source maps
 *   and native symbols under. Left to the native SDK when unavailable.
 * - sendDefaultPii off, no screenshots / view hierarchy, and every event,
 *   transaction and breadcrumb passes through the scrubber in sentry-scrub.ts.
 *
 * The SENTRY_AUTH_TOKEN used to upload source maps is an EAS secret read at
 * build time only; it is never bundled (see docs/OBSERVABILITY.md).
 */
import * as Sentry from "@sentry/react-native";
import * as Application from "expo-application";
import { isRunningInExpoGo } from "expo";

import { scrubBreadcrumb, scrubEvent } from "@/lib/sentry-scrub";

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() ?? "";

type AppEnv = "development" | "preview" | "production";

function resolveAppEnv(): AppEnv {
  const raw = process.env.EXPO_PUBLIC_APP_ENV?.trim().toLowerCase();
  if (raw === "production" || raw === "preview" || raw === "development") return raw;
  return __DEV__ ? "development" : "production";
}

export const appEnv: AppEnv = resolveAppEnv();
export const isSentryEnabled = dsn.length > 0;

function resolveRelease(): { release?: string; dist?: string } {
  const id = Application.applicationId;
  const version = Application.nativeApplicationVersion;
  const build = Application.nativeBuildVersion;
  if (!id || !version) return {};
  return {
    release: build ? `${id}@${version}+${build}` : `${id}@${version}`,
    dist: build ?? undefined,
  };
}

/**
 * Expo Router navigation tracing. Registered with the root navigation container
 * from app/_layout.tsx via {@link registerNavigationContainer}.
 */
export const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: !isRunningInExpoGo(),
});

let initialised = false;

export function initSentry(): void {
  if (initialised || !isSentryEnabled) return;
  initialised = true;

  const { release, dist } = resolveRelease();

  Sentry.init({
    dsn,
    environment: appEnv,
    release,
    dist,
    debug: false,
    enabled: true,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    tracesSampleRate: appEnv === "production" ? 0.1 : 1.0,
    enableNativeFramesTracking: !isRunningInExpoGo(),
    integrations: [navigationIntegration],
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
  });
}

/** Hooks the Expo Router root container into navigation tracing. Safe when Sentry is off. */
export function registerNavigationContainer(ref: unknown): void {
  if (!isSentryEnabled) return;
  navigationIntegration.registerNavigationContainer(ref);
}

/** Only the opaque auth user id is ever attached (no phone, email or name). */
export function setSentryUser(userId: string | null): void {
  if (!isSentryEnabled) return;
  Sentry.setUser(userId ? { id: userId } : null);
}

/** Reports an error; returns the Sentry event id, or null when Sentry is off. */
export function captureError(error: unknown, context?: Record<string, unknown>): string | null {
  if (!isSentryEnabled) return null;
  return Sentry.captureException(error, context ? { extra: context } : undefined);
}

export { Sentry };
