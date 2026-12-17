import { languages, resources, type Language } from "@nothomealone/translations";
import { createInstance, type i18n as I18n } from "i18next";
import type { NotificationParams } from "./notification-recipients.ts";

/** What a notification's text is made of, as the in-app list stores it. */
export interface NotificationTextSource {
  readonly namespace: string;
  readonly titleKey: string;
  readonly bodyKey: string | null;
  readonly params: NotificationParams;
}

export interface NotificationText {
  readonly title: string;
  /** Empty for a notification with a title alone. */
  readonly body: string;
}

/** The longest title and body a channel shows, in characters; no limit when left out. */
export interface NotificationTextLimits {
  readonly titleMaxLength?: number;
  readonly bodyMaxLength?: number;
}

/**
 * Renders a notification's texts in the recipient's language, from the same translations the web
 * app shows the in-app list with, for the channels whose text is shown by something other than the
 * app, such as a push or an email. The texts are plain, never escaped: a channel that needs HTML
 * escapes them itself.
 */
export class NotificationTextRenderer {
  readonly #i18n: I18n;

  constructor(fallbackLanguage: Language) {
    this.#i18n = createInstance();
    void this.#i18n.init({
      resources,
      lng: fallbackLanguage,
      fallbackLng: fallbackLanguage,
      supportedLngs: languages,
      ns: Object.keys(resources[fallbackLanguage]),
      interpolation: { escapeValue: false },
      initAsync: false,
    });
  }

  render(
    source: NotificationTextSource,
    language: Language,
    limits: NotificationTextLimits = {},
  ): NotificationText {
    const t = this.#i18n.getFixedT(language, source.namespace);
    return {
      title: truncated(t(source.titleKey, { ...source.params }), limits.titleMaxLength),
      body:
        source.bodyKey === null
          ? ""
          : truncated(t(source.bodyKey, { ...source.params }), limits.bodyMaxLength),
    };
  }

  /** One text of a namespace, such as a type's name on the settings page. */
  text(
    namespace: string,
    key: string,
    language: Language,
    params: NotificationParams = {},
  ): string {
    return this.#i18n.getFixedT(language, namespace)(key, { ...params });
  }
}

/** The text cut to `maxLength` characters, an ellipsis last, never in the middle of one. */
function truncated(text: string, maxLength: number | undefined): string {
  if (maxLength === undefined) return text;
  const characters = Array.from(text);
  if (characters.length <= maxLength) return text;
  return `${characters.slice(0, maxLength - 1).join("")}…`;
}
