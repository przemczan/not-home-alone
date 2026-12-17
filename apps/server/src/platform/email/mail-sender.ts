import type { EmailSendingFailure } from "@nothomealone/contracts";

/** One email, rendered: its plain-text and HTML parts say the same. */
export interface EmailMessage {
  /** The recipient's address. */
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** Why an email wasn't sent: email is off, or the mail server didn't take it. */
export type MailSendingFailure = "not-set" | EmailSendingFailure;

export type MailSendingResult =
  { readonly sent: true } | { readonly sent: false; readonly reason: MailSendingFailure };

/**
 * The platform's one way to send an email (docs/architecture/decisions/0020-email.md). It sends
 * only while an admin has set a mail server, reading it at each send, and never throws for a
 * failed send: the result says why, so a caller decides whether it matters.
 */
export interface MailSender {
  /** Whether a mail server is set, so an email can be sent at all. */
  isSet(): boolean;
  send(message: EmailMessage): Promise<MailSendingResult>;
}
