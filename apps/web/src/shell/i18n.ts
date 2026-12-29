import { languages, resources, type Language } from "@nothomealone/translations";
import { createInstance } from "i18next";
import { useLayoutEffect } from "react";
import { initReactI18next } from "react-i18next";

/** The language the app starts in, until it knows the member's or the instance's. */
export const fallbackLanguage = "pl" satisfies Language;

export const i18n = createInstance();

function showLanguage(language: string): void {
  document.documentElement.lang = language;
}

i18n.on("languageChanged", showLanguage);

void i18n.use(initReactI18next).init({
  resources,
  lng: fallbackLanguage,
  fallbackLng: fallbackLanguage,
  supportedLngs: languages,
  defaultNS: "common",
  ns: [
    "common",
    "accounts",
    "notifications",
    "shopping-list",
    "calendar",
    "chat",
    "tasks",
    "rewards",
    "notes",
    "location",
    "documents",
    "webhooks",
  ],
  interpolation: { escapeValue: false },
  initAsync: false,
});

/**
 * Shows the app in a language: the member's own, else the instance's default. A layout
 * effect, so the switch happens before the browser paints and no text flashes in the fallback.
 */
export function useLanguage(language: Language | undefined): void {
  useLayoutEffect(() => {
    if (language !== undefined) void i18n.changeLanguage(language);
  }, [language]);
}
