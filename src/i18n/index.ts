/**
 * English only (owner decision D-EN, 2026-12-08): one `en` resource, a fixed
 * language and no device-locale detection. The i18next plumbing stays so every
 * screen keeps using t() keys from en.json (scripts/check-i18n-keys.mjs checks
 * that every literal key exists).
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./en.json";

void i18n.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources: {
    en: { translation: en },
  },
  lng: "en",
  fallbackLng: "en",
  supportedLngs: ["en"],
  interpolation: { escapeValue: false },
});

export default i18n;
