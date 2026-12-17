import type { EmailSendingFailure } from "@nothomealone/contracts";
import { createTransport, type SMTPTransportOptions } from "nodemailer";
import type { Logger } from "../logger.ts";
import type { EmailSettings, MailServerConnection } from "./email-settings.ts";
import type { EmailMessage, MailSender, MailSendingResult } from "./mail-sender.ts";

/**
 * How long each step may take, so a mail server that doesn't answer fails a send in seconds rather
 * than nodemailer's minutes, while an admin waits on Send test email.
 */
export const SMTP_TIMEOUT_MS = 10_000;

/** The nodemailer codes of a mail server that refused the sign-in, or needs one we can't give. */
const AUTHENTICATION_CODES: ReadonlySet<string> = new Set(["EAUTH", "ENOAUTH"]);
/** The codes of a mail server that took the connection but refused the email or its address. */
const REJECTION_CODES: ReadonlySet<string> = new Set(["EENVELOPE", "EMESSAGE"]);

export interface SmtpMailSenderDependencies {
  readonly settings: Pick<EmailSettings, "isSet" | "connection">;
  readonly logger: Pick<Logger, "warn">;
}

/**
 * The mail sending port over SMTP, on nodemailer. It reads the mail server at each send, so a
 * change in Settings › Email applies to the next email, and opens one connection per email: the
 * server sends a few a day, so a pool would only hold connections open.
 */
export class SmtpMailSender implements MailSender {
  readonly #settings: SmtpMailSenderDependencies["settings"];
  readonly #logger: SmtpMailSenderDependencies["logger"];

  constructor(dependencies: SmtpMailSenderDependencies) {
    this.#settings = dependencies.settings;
    this.#logger = dependencies.logger;
  }

  isSet(): boolean {
    return this.#settings.isSet();
  }

  async send(message: EmailMessage): Promise<MailSendingResult> {
    const server = this.#settings.connection();
    if (server === null) return { sent: false, reason: "not-set" };
    const transport = createTransport(transportOptions(server));
    try {
      await transport.sendMail({
        from:
          server.senderName === null
            ? server.senderAddress
            : { name: server.senderName, address: server.senderAddress },
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { sent: true };
    } catch (error) {
      const reason = failureOf(error);
      this.#logger.warn(
        { mailServer: mailServerAnswerOf(error, message.to), reason },
        "The mail server didn't take an email",
      );
      return { sent: false, reason };
    } finally {
      transport.close();
    }
  }
}

function transportOptions(server: MailServerConnection): SMTPTransportOptions {
  return {
    host: server.host,
    port: server.port,
    secure: server.security === "tls",
    requireTLS: server.security === "starttls",
    ignoreTLS: server.security === "none",
    ...(server.username === null
      ? {}
      : { auth: { user: server.username, pass: server.password ?? "" } }),
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    dnsTimeout: SMTP_TIMEOUT_MS,
    // Our emails are text and HTML alone: nothing may make nodemailer read a file or fetch a URL.
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

/** What the log keeps of a failed send: the mail server's answer, never the password. */
export interface MailServerAnswer {
  readonly message: string;
  readonly code?: string;
  readonly command?: string;
  readonly responseCode?: number;
}

/**
 * The mail server's answer in nodemailer's error, with the recipient's address left out: a log is
 * read by admins, who need not know members' emails. nodemailer also lists the refused recipients,
 * which are never kept.
 */
export function mailServerAnswerOf(error: unknown, recipient: string): MailServerAnswer {
  const withoutRecipient = (text: string) => text.replaceAll(recipient, "<recipient>");
  if (!(error instanceof Error)) return { message: withoutRecipient(String(error)) };
  return {
    message: withoutRecipient(error.message),
    ...("code" in error && typeof error.code === "string" ? { code: error.code } : {}),
    ...("command" in error && typeof error.command === "string" ? { command: error.command } : {}),
    ...("responseCode" in error && typeof error.responseCode === "number"
      ? { responseCode: error.responseCode }
      : {}),
  };
}

/** Why the mail server didn't take the email, from nodemailer's error; anything else is the connection. */
export function failureOf(error: unknown): EmailSendingFailure {
  // A failed send rejects with an Error carrying nodemailer's code; anything else has none.
  const code =
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : "";
  if (AUTHENTICATION_CODES.has(code)) return "authentication-failed";
  if (REJECTION_CODES.has(code)) return "rejected";
  return "connection-failed";
}
