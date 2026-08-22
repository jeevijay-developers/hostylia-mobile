import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import * as Localization from "expo-localization";

import en from "./en.json";
import hi from "./hi.json";

const deviceLang = Localization.getLocales()[0]?.languageCode ?? "en";
const lng = deviceLang === "hi" ? "hi" : "en";

void i18n.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources: {
    en: { translation: en },
    hi: { translation: hi },
  },
  lng,
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

export default i18n;
