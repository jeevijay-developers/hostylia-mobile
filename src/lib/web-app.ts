/**
 * Hostylia web app URLs the mobile app hands off to.
 *
 * The product and the marketing site are ONE web deployment on
 * `www.hostylia.com` (the apex 308s to www; legal pages: legal.ts). It is also
 * the Supabase Auth `site_url`, and `https://www.hostylia.com/**` is on the
 * Auth redirect allow-list, so the password-reset `redirectTo` is honoured.
 * `app.hostylia.com` has no DNS record (V2-RELEASE R1, checked 2026-12-08):
 * do not switch back to it until it resolves AND is on the allow-list.
 */
export const WEB_APP_ORIGIN = "https://www.hostylia.com";

/** Supabase recovery email lands here; the web finishes the reset (V5). */
export const RESET_PASSWORD_REDIRECT_URL = `${WEB_APP_ORIGIN}/reset-password`;

/**
 * "New here? Apply to a hostel" (V6). The web has no slug-less `/apply` page:
 * `/apply/$propertySlug` needs a known hostel, and the only hostel picker is the
 * Student path of `/signup`, which submits through the same public-admission API
 * as `/apply/$propertySlug`. So the entry point is `/signup`; use
 * `applyUrlForProperty` when a slug is known (e.g. from a QR / share link).
 */
export const APPLY_URL = `${WEB_APP_ORIGIN}/signup`;

export function applyUrlForProperty(propertySlug: string): string {
  return `${WEB_APP_ORIGIN}/apply/${encodeURIComponent(propertySlug)}`;
}
