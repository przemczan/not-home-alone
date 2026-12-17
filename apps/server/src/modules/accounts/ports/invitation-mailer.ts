import type { Language } from "@nothomealone/translations";
import type { Role } from "../domain/member.ts";

/**
 * Why the mail server didn't take an email: it couldn't be reached, it refused the sign-in, or it
 * refused the email or its address.
 */
export type EmailSendingFailure = "connection-failed" | "authentication-failed" | "rejected";

/** How sending one email went: sent, no mail server set, or the mail server didn't take it. */
export type EmailDelivery =
  | { readonly status: "sent" }
  | { readonly status: "not-set" }
  | { readonly status: "failed"; readonly reason: EmailSendingFailure };

export interface InvitationEmail {
  /** The invitee's address. */
  readonly to: string;
  /** The email's language; null for the instance's default language. */
  readonly language: Language | null;
  readonly role: Role;
  /** The invitation's link as a path on the instance, such as `/join#token`. */
  readonly joinPath: string;
  readonly expiresAt: Date;
  /** The display name of the admin who sends it. */
  readonly inviterName: string;
}

/**
 * Sends an invitation by email (docs/accounts-and-access/decisions/0004-joining.md) through the
 * platform's mail sender; `main` binds it. It never throws for a failed send.
 */
export interface InvitationMailer {
  /** Whether a mail server is set, so an invitation can be sent at all. */
  isSet(): boolean;
  send(email: InvitationEmail): Promise<EmailDelivery>;
}
