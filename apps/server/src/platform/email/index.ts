// Email (docs/architecture/decisions/0020-email.md), as the composition root wires it.
import type { Language } from "@nothomealone/translations";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import { EmailLayout } from "./email-layout.ts";
import { EmailSettings } from "./email-settings.ts";
import type { MailSender } from "./mail-sender.ts";
import { SmtpMailSender } from "./smtp-mail-sender.ts";

export {
  EmailLayout,
  EmailLinkError,
  escapeHtml,
  type EmailContent,
  type EmailLink,
  type EmailParams,
  type RenderedEmail,
} from "./email-layout.ts";
export { EmailSettings, type MailServerConnection } from "./email-settings.ts";
export { createEmailSettingsHandlers, TEST_EMAIL_LIMITS } from "./email-settings-routes.ts";
export type {
  EmailMessage,
  MailSender,
  MailSendingFailure,
  MailSendingResult,
} from "./mail-sender.ts";
export { SmtpMailSender } from "./smtp-mail-sender.ts";

/**
 * What the platform and modules send email with: the one sending port, which tells whether email
 * is on, and the one layout every email is rendered in.
 */
export interface Email {
  readonly sender: MailSender;
  readonly layout: EmailLayout;
}

export interface EmailPlatform extends Email {
  readonly settings: EmailSettings;
}

export interface EmailPlatformDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  readonly secretKey: Uint8Array;
  /** Where members reach the instance; every link in an email starts with it. */
  readonly origin: string;
  readonly familyName: () => string | null;
  readonly defaultLanguage: Language;
  readonly logger: Logger;
  /** SMTP by default; tests pass a fake, which reaches no mail server. */
  readonly sender?: MailSender;
}

export function createEmailPlatform(dependencies: EmailPlatformDependencies): EmailPlatform {
  const settings = new EmailSettings(dependencies);
  return {
    settings,
    sender: dependencies.sender ?? new SmtpMailSender({ settings, logger: dependencies.logger }),
    layout: new EmailLayout({
      origin: dependencies.origin,
      familyName: dependencies.familyName,
      fallbackLanguage: dependencies.defaultLanguage,
    }),
  };
}
