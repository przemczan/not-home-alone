import type { Language } from "@nothomealone/translations";
import type { EmailDelivery } from "./email-delivery.ts";

export interface ConfirmationEmail {
  /** The pending email the link confirms. */
  readonly to: string;
  /** The member's language; null for the instance's default language. */
  readonly language: Language | null;
  /** The member's own time zone, which the expiry is written in; null for the family's. */
  readonly timeZone: string | null;
  /** The link as a path on the instance, such as `/confirm-email#token`. */
  readonly confirmPath: string;
  readonly expiresAt: Date;
}

/**
 * Sends an email confirmation link (docs/accounts-and-access/decisions/0027-confirmed-email.md)
 * through the platform's mail sender; `main` binds it. It never throws for a failed send.
 */
export interface ConfirmationMailer {
  /** Whether a mail server is set, so a link can be sent at all. */
  isSet(): boolean;
  sendConfirmationLink(email: ConfirmationEmail): Promise<EmailDelivery>;
}
