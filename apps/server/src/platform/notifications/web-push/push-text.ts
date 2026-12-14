import { languages, resources, type Language } from "@nothomealone/translations";
import { createInstance, type i18n as I18n } from "i18next";
import type { NotificationParams } from "../notification-recipients.ts";

/** The longest title a push shows; lock screens cut longer ones anyway. */
export const PUSH_TITLE_MAX_LENGTH = 120;
export const PUSH_BODY_MAX_LENGTH = 240;

/** What a notification's text is made of, as the in-app list stores it. */
export interface PushTextSource {
  readonly namespace: string;
  readonly titleKey: string;
  readonly bodyKey: string | null;
  readonly params: NotificationParams;
}

export interface PushText {
  readonly title: string;
  /** Empty for a notification with a title alone. */
  readonly body: string;
}

/**
 * Renders a notification's title and body for a push, in the recipient's language, from the same
 * translations the web app shows the in-app list with. A push is shown by the device, not the app,
 * so its text is rendered on the server.
 */
export class PushTextRenderer {
  readonly #i18n: I18n;

  constructor(fallbackLanguage: Language) {
    this.#i18n = createInstance();
    void this.#i18n.init({
      resources,
      lng: fallbackLanguage,
      fallbackLng: fallbackLanguage,
      supportedLngs: languages,
      ns: Object.keys(resources[fallbackLanguage]),
      // A push is plain text, never HTML.
      interpolation: { escapeValue: false },
      initAsync: false,
    });
  }

  render(source: PushTextSource, language: Language): PushText {
    const t = this.#i18n.getFixedT(language, source.namespace);
    return {
      title: truncated(t(source.titleKey, { ...source.params }), PUSH_TITLE_MAX_LENGTH),
      body:
        source.bodyKey === null
          ? ""
          : truncated(t(source.bodyKey, { ...source.params }), PUSH_BODY_MAX_LENGTH),
    };
  }
}

/** The text cut to `maxLength` characters, an ellipsis last, never in the middle of one. */
function truncated(text: string, maxLength: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxLength) return text;
  return `${characters.slice(0, maxLength - 1).join("")}…`;
}
