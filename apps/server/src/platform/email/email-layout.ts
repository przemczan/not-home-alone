import { languages, resources, type Language, type Namespace } from "@nothomealone/translations";
import { createInstance, type i18n as I18n, type TFunction } from "i18next";

/** The values an email's texts put in their placeholders. */
export type EmailParams = Readonly<Record<string, string | number>>;

/** A link in an email: its text by translation key, and a path on the instance, such as `/account`. */
export interface EmailLink {
  readonly labelKey: string;
  /** Starts with one `/`; the layout makes it absolute on the instance's origin. */
  readonly path: string;
}

/**
 * What one email says, by translation keys of one namespace: the layout renders it in the
 * recipient's language, in plain text and HTML alike.
 */
export interface EmailContent {
  readonly namespace: Namespace;
  readonly subjectKey: string;
  /** The body, one key per paragraph. */
  readonly paragraphKeys: readonly string[];
  /** The values every text of the email may put in its placeholders. */
  readonly params?: EmailParams;
  /** The one thing the email asks the recipient to do, such as confirming their email. */
  readonly button?: EmailLink;
  /** Why the recipient got the email, and where they change that, such as Account › Notifications. */
  readonly footer?: { readonly whyKey: string; readonly link?: EmailLink };
}

export interface RenderedEmail {
  /** One line. */
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface EmailLayoutDependencies {
  /** Where members reach the instance, such as `https://family.example`; every link starts with it. */
  readonly origin: string;
  /** The family's name, read at each email; null for none, which shows the app's name instead. */
  readonly familyName: () => string | null;
  /** The language a text missing in the recipient's falls back to. */
  readonly fallbackLanguage: Language;
}

/** Thrown for a link that wouldn't stay on the instance's origin. */
export class EmailLinkError extends Error {
  override readonly name = "EmailLinkError";
}

/**
 * The one layout every email has (docs/architecture/decisions/0020-email.md): the family's name as
 * its header, the body, an optional button, and a footer saying where it came from. Texts come
 * from the same translations as the apps; every value is escaped in the HTML part.
 */
export class EmailLayout {
  readonly #i18n: I18n;
  readonly #origin: URL;
  readonly #familyName: () => string | null;

  constructor(dependencies: EmailLayoutDependencies) {
    this.#origin = new URL(dependencies.origin);
    this.#familyName = dependencies.familyName;
    this.#i18n = createInstance();
    void this.#i18n.init({
      resources,
      lng: dependencies.fallbackLanguage,
      fallbackLng: dependencies.fallbackLanguage,
      supportedLngs: languages,
      ns: Object.keys(resources[dependencies.fallbackLanguage]),
      // The texts are rendered as plain text, then escaped once for the HTML part.
      interpolation: { escapeValue: false },
      initAsync: false,
    });
  }

  render(content: EmailContent, language: Language): RenderedEmail {
    const t = this.#i18n.getFixedT(language, content.namespace);
    const shared = this.#i18n.getFixedT(language, "email");
    const params = { ...content.params };
    const parts: EmailParts = {
      header: this.#familyName() ?? this.#i18n.getFixedT(language, "common")("appName"),
      paragraphs: content.paragraphKeys.map((key) => t(key, params)),
      button: content.button === undefined ? undefined : this.#link(content.button, t, params),
      linkFallback: shared("layout.linkFallback"),
      why: content.footer === undefined ? undefined : t(content.footer.whyKey, params),
      footerLink:
        content.footer?.link === undefined ? undefined : this.#link(content.footer.link, t, params),
      sentFrom: shared("layout.sentFrom", { address: this.#origin.origin }),
    };
    return {
      subject: oneLine(t(content.subjectKey, params)),
      text: plainText(parts),
      html: html(parts, language),
    };
  }

  /** The link's text, and its path made absolute on the instance's origin. */
  #link(link: EmailLink, t: TFunction, params: EmailParams): RenderedLink {
    if (!link.path.startsWith("/") || link.path.startsWith("//")) {
      throw new EmailLinkError(`An email link must be a path on the instance: ${link.path}`);
    }
    const url = new URL(link.path, this.#origin);
    if (url.origin !== this.#origin.origin) {
      throw new EmailLinkError(`An email link must stay on the instance: ${link.path}`);
    }
    return { label: t(link.labelKey, params), url: url.href };
  }
}

interface RenderedLink {
  readonly label: string;
  readonly url: string;
}

/** An email's texts, rendered in one language, before they become its plain-text and HTML parts. */
interface EmailParts {
  readonly header: string;
  readonly paragraphs: readonly string[];
  readonly button: RenderedLink | undefined;
  readonly linkFallback: string;
  readonly why: string | undefined;
  readonly footerLink: RenderedLink | undefined;
  readonly sentFrom: string;
}

function plainText(parts: EmailParts): string {
  const blocks = [parts.header, ...parts.paragraphs];
  if (parts.button !== undefined) blocks.push(`${parts.button.label}: ${parts.button.url}`);
  const footer = [
    ...(parts.why === undefined ? [] : [parts.why]),
    ...(parts.footerLink === undefined
      ? []
      : [`${parts.footerLink.label}: ${parts.footerLink.url}`]),
    parts.sentFrom,
  ];
  return `${blocks.join("\n\n")}\n\n--\n${footer.join("\n")}\n`;
}

const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const TEXT_COLOUR = "#1f2328";
const MUTED_COLOUR = "#59636e";
const ACCENT_COLOUR = "#1f6feb";

/** Inline styles alone, in one centred table, as email readers drop style sheets. */
function html(parts: EmailParts, language: Language): string {
  const paragraphs = parts.paragraphs
    .map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph)}</p>`)
    .join("");
  const button =
    parts.button === undefined
      ? ""
      : `<p style="margin:24px 0"><a href="${escapeHtml(parts.button.url)}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:${ACCENT_COLOUR};color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(parts.button.label)}</a></p>` +
        `<p style="margin:0 0 16px;font-size:13px;color:${MUTED_COLOUR}">${escapeHtml(parts.linkFallback)}<br><a href="${escapeHtml(parts.button.url)}" style="color:${ACCENT_COLOUR};word-break:break-all">${escapeHtml(parts.button.url)}</a></p>`;
  const why =
    parts.why === undefined ? "" : `<p style="margin:0 0 8px">${escapeHtml(parts.why)}</p>`;
  const footerLink =
    parts.footerLink === undefined
      ? ""
      : `<p style="margin:0 0 8px"><a href="${escapeHtml(parts.footerLink.url)}" style="color:${MUTED_COLOUR}">${escapeHtml(parts.footerLink.label)}</a></p>`;
  return [
    "<!DOCTYPE html>",
    `<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>`,
    `<body style="margin:0;padding:0;background:#f6f8fa">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fa"><tr><td align="center" style="padding:24px 12px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;${FONT};color:${TEXT_COLOUR};font-size:15px;line-height:1.5">`,
    `<tr><td style="padding:20px 24px;border-bottom:1px solid #d1d9e0;font-size:18px;font-weight:600">${escapeHtml(parts.header)}</td></tr>`,
    `<tr><td style="padding:24px">${paragraphs}${button}</td></tr>`,
    `<tr><td style="padding:16px 24px;border-top:1px solid #d1d9e0;font-size:13px;color:${MUTED_COLOUR}">${why}${footerLink}<p style="margin:0">${escapeHtml(parts.sentFrom)}</p></td></tr>`,
    "</table></td></tr></table></body></html>",
  ].join("\n");
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

/** A subject is one header line: a line break in a value would end it. */
function oneLine(text: string): string {
  return text.replaceAll(/\s*[\r\n]+\s*/g, " ").trim();
}
