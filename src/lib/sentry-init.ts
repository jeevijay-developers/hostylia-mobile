/**
 * Side-effect module: starts Sentry. Imported FIRST in app/_layout.tsx, so it
 * runs before any module that can throw while being imported (ES imports are
 * hoisted, so an inline initSentry() call in the layout runs after them).
 * sentry.ts must never import supabase or any feature module.
 *
 * Captures start-up crashes only when EXPO_PUBLIC_SENTRY_DSN is set. A release
 * build missing the Supabase env is stopped at build time instead
 * (assertSupabaseEnv in app.config.ts), since such a build usually lacks the
 * DSN as well.
 */
import { initSentry } from "@/lib/sentry";

initSentry();
