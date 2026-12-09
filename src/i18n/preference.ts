/**
 * The app is English only (owner decision D-EN, 2026-12-08), so there is no
 * language preference any more. Builds before D-EN saved the in-app language
 * choice under this SecureStore key; it is deleted once at startup so no stale
 * value lingers on the device. Safe to call every launch (no-op when absent).
 */
import * as SecureStore from "expo-secure-store";

const LEGACY_LOCALE_KEY = "hostylia.locale";

export async function clearLegacyLanguagePreference(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(LEGACY_LOCALE_KEY);
  } catch {
    // SecureStore unavailable (web/dev): nothing was stored there either.
  }
}
