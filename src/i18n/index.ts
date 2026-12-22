/**
 * English only (owner decision D-EN, 2026-12-08): one `en` resource, a fixed
 * language and no device-locale detection. The i18next plumbing stays so every
 * screen keeps using t() keys from en.json (scripts/check-i18n-keys.mjs checks
 * that every literal key exists).
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./en.json";

/**
 * A key with no string behind it (a typo, a dynamic key whose value has no entry, or a key that
 * names a whole group) must never reach the screen as "adminDashboard.plan.soonPlan". Show the last
 * segment as plain words instead ("soonPlan" -> "Soon plan") and let dev builds warn about it.
 */
function humaniseKey(key: string): string {
  const last = key.split(".").pop() ?? key;
  const words = last
    .replace(/_(zero|one|two|few|many|other)$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  const text = words.charAt(0).toUpperCase() + words.slice(1);
  if (__DEV__) console.warn(`[i18n] missing translation for "${key}"`);
  return text;
}

void i18n.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources: {
    en: { translation: en },
  },
  lng: "en",
  fallbackLng: "en",
  supportedLngs: ["en"],
  interpolation: { escapeValue: false },
  parseMissingKeyHandler: humaniseKey,
});

export default i18n;
