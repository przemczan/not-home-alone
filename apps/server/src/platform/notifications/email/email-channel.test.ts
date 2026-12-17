import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import {
  EmailLayout,
  type EmailMessage,
  type MailSender,
  type MailSendingResult,
} from "../../email/index.ts";
import type { DeliveredNotification } from "../notification-channel.ts";
import type { NotificationRecipient } from "../notification-recipients.ts";
import { NotificationTextRenderer } from "../notification-text.ts";
import type { RegisteredNotificationType } from "../notification-types.ts";
import { ADMIN_RESET, platformNotificationTypes } from "../platform-notification-types.ts";
import { SendQueue } from "../send-queue.ts";
import { EMAIL_SUBJECT_MAX_LENGTH, EmailChannel } from "./email-channel.ts";

const ORIGIN = "https://family.example";

const adminResetDeclaration = platformNotificationTypes.find((type) => type.name === ADMIN_RESET);
if (adminResetDeclaration === undefined) throw new Error("No admin-reset type");

const adminReset: RegisteredNotificationType = {
  type: ADMIN_RESET,
  moduleKey: null,
  namespace: "notifications",
  offersEmail: true,
  declaration: adminResetDeclaration,
};

/** A module's type with a title alone, named by its title on the settings page. */
const welcome: RegisteredNotificationType = {
  type: "accounts.welcome",
  moduleKey: "accounts",
  namespace: "accounts",
  offersEmail: true,
  declaration: { name: "welcome", titleKey: "setup.member.title", audience: "members" },
};

/** Records every email and answers what the test sets: a result, or a throw, per address. */
class FakeMailSender implements MailSender {
  readonly sent: EmailMessage[] = [];
  set = true;
  /** While true, every send waits for ever, noting only that it started. */
  hold = false;
  started = 0;
  readonly results = new Map<string, MailSendingResult | Error>();

  isSet(): boolean {
    return this.set;
  }

  send(message: EmailMessage): Promise<MailSendingResult> {
    this.started += 1;
    if (this.hold) return new Promise(() => undefined);
    const result = this.results.get(message.to) ?? { sent: true };
    if (result instanceof Error) return Promise.reject(result);
    if (result.sent) this.sent.push(message);
    return Promise.resolve(result);
  }
}

function recipient(
  memberId: string,
  options: Partial<Pick<NotificationRecipient, "language" | "disabled" | "email">> = {},
): NotificationRecipient {
  return {
    memberId,
    role: "parent",
    isAdmin: true,
    language: options.language ?? "en",
    disabled: options.disabled ?? false,
    timeZone: "UTC",
    email: options.email === undefined ? `${memberId}@example.com` : options.email,
  };
}

function notification(
  member: NotificationRecipient,
  options: Partial<Pick<DeliveredNotification, "type" | "link" | "params">> = {},
): DeliveredNotification {
  return {
    id: randomUUID(),
    familyId: "family",
    recipient: member,
    type: options.type ?? adminReset,
    itemId: null,
    params: options.params ?? { adminName: "Ola" },
    link: options.link === undefined ? "/settings/audit-log" : options.link,
    createdAt: new Date("2026-06-10T12:00:00.000Z"),
  };
}

function setup() {
  const lines: Record<string, unknown>[] = [];
  const logger = pino(
    { level: "info" },
    {
      write: (line: string) => {
        const entry: unknown = JSON.parse(line);
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- pino writes JSON objects.
        lines.push(entry as Record<string, unknown>);
      },
    },
  );
  const sender = new FakeMailSender();
  const queue = new SendQueue({ name: "email", logger, concurrency: 2, limit: 100 });
  const channel = new EmailChannel({
    email: {
      sender,
      layout: new EmailLayout({
        origin: ORIGIN,
        familyName: () => "The Smiths",
        fallbackLanguage: "en",
      }),
    },
    texts: new NotificationTextRenderer("en"),
    queue,
    logger,
  });
  /** Sends a batch and waits for its emails. */
  const send = async (batch: readonly DeliveredNotification[]): Promise<void> => {
    channel.send(batch);
    await queue.idle();
  };
  return { channel, lines, queue, send, sender };
}

describe("EmailChannel", () => {
  it("is the email channel", () => {
    expect(setup().channel.key).toBe("email");
  });

  it("emails a notification once to the recipient's confirmed email, in English", async () => {
    const { send, sender } = setup();

    await send([notification(recipient("ola"))]);

    expect(sender.sent).toHaveLength(1);
    const [email] = sender.sent;
    expect(email?.to).toBe("ola@example.com");
    expect(email?.subject).toBe("An admin was reset");
    expect(email?.text).toContain(
      "Ola's password and second factor were reset from the server. If you didn't expect this, check the audit log.",
    );
    expect(email?.html).toContain(
      "Ola&#39;s password and second factor were reset from the server. If you didn&#39;t expect this, check the audit log.",
    );
    for (const part of [email?.text, email?.html]) {
      expect(part).toContain("Open in NotHomeAlone");
      expect(part).toContain("You get this email because email is on for Admin reset.");
      expect(part).toContain("Turn these emails off in Account › Notifications");
    }
    expect(email?.html).toContain('<html lang="en">');
  });

  it("renders each recipient's email in their own language", async () => {
    const { send, sender } = setup();

    await send([
      notification(recipient("ola", { language: "pl" })),
      notification(recipient("ben", { language: "en" })),
    ]);

    const ola = sender.sent.find((email) => email.to === "ola@example.com");
    const ben = sender.sent.find((email) => email.to === "ben@example.com");
    expect(ola?.subject).toBe("Zresetowano konto administratora");
    expect(ola?.text).toContain("Hasło i drugi składnik konta Ola zresetowano z serwera.");
    expect(ola?.text).toContain("Otwórz w NotHomeAlone");
    expect(ola?.text).toContain(
      "Dostajesz ten e-mail, bo masz włączone e-maile dla: Reset administratora.",
    );
    expect(ola?.text).toContain("Wyłącz te e-maile w Konto › Powiadomienia");
    expect(ola?.html).toContain('<html lang="pl">');
    expect(ben?.subject).toBe("An admin was reset");
  });

  it("links the button to the notification's link on the origin, and the footer to the settings", async () => {
    const { send, sender } = setup();

    await send([notification(recipient("ola"), { link: "/tasks/1?view=a&b" })]);

    const [email] = sender.sent;
    expect(email?.text).toContain(`Open in NotHomeAlone: ${ORIGIN}/tasks/1?view=a&b`);
    expect(email?.html).toContain(`href="${ORIGIN}/tasks/1?view=a&amp;b"`);
    expect(email?.text).toContain(
      `Turn these emails off in Account › Notifications: ${ORIGIN}/account/notifications`,
    );
    expect(email?.html).toContain(`href="${ORIGIN}/account/notifications"`);
  });

  it("links the button to the notification list for a notification with no link", async () => {
    const { send, sender } = setup();

    await send([notification(recipient("ola"), { link: null })]);

    expect(sender.sent[0]?.text).toContain(`Open in NotHomeAlone: ${ORIGIN}/notifications`);
    expect(sender.sent[0]?.html).toContain(`href="${ORIGIN}/notifications"`);
  });

  it("emails a notification with a title alone, with no body paragraph, named by its title", async () => {
    const { send, sender } = setup();

    await send([notification(recipient("ola"), { type: welcome, params: { displayName: "Ola" } })]);

    const [email] = sender.sent;
    expect(email?.subject).toBe("Welcome, Ola");
    expect(email?.text).toContain("You get this email because email is on for Welcome, Ola.");
  });

  it("escapes the params in the HTML part and keeps them plain in the text part", async () => {
    const { send, sender } = setup();

    await send([notification(recipient("ola"), { params: { adminName: "<b>Ola</b> & co" } })]);

    const [email] = sender.sent;
    expect(email?.text).toContain("<b>Ola</b> & co's password");
    expect(email?.html).toContain("&lt;b&gt;Ola&lt;/b&gt; &amp; co&#39;s password");
    expect(email?.html).not.toContain("<b>Ola</b>");
    expect(email?.html).not.toContain("&amp;lt;");
  });

  it("cuts a long subject to its limit", async () => {
    const { send, sender } = setup();

    await send([
      notification(recipient("ola"), {
        type: welcome,
        params: { displayName: "x".repeat(400) },
      }),
    ]);

    const subject = sender.sent[0]?.subject ?? "";
    expect(Array.from(subject)).toHaveLength(EMAIL_SUBJECT_MAX_LENGTH);
    expect(subject.endsWith("…")).toBe(true);
  });

  it("emails nobody disabled nor without a confirmed email", async () => {
    const { send, sender } = setup();

    await send([
      notification(recipient("ola", { disabled: true })),
      notification(recipient("ben", { email: null })),
      notification(recipient("cyd")),
    ]);

    expect(sender.sent.map((email) => email.to)).toEqual(["cyd@example.com"]);
  });

  it("emails nothing while no mail server is set", async () => {
    const { send, sender, queue } = setup();
    sender.set = false;

    await send([notification(recipient("ola")), notification(recipient("ben"))]);

    expect(sender.sent).toEqual([]);
    expect(queue.waiting).toBe(0);
  });

  it("answers at once, before the mail server does", () => {
    const { channel, queue, sender } = setup();
    sender.hold = true;

    channel.send([
      notification(recipient("ola")),
      notification(recipient("ben")),
      notification(recipient("cyd")),
    ]);

    // Two at a time; the third waits in the queue.
    expect(sender.started).toBe(2);
    expect(queue.waiting).toBe(1);
    expect(sender.sent).toEqual([]);
  });

  it("logs a refused email at warn without the address, and goes on with the others", async () => {
    const { lines, send, sender } = setup();
    sender.results.set("ola@example.com", { sent: false, reason: "rejected" });
    const refused = notification(recipient("ola"));

    await send([refused, notification(recipient("ben"))]);

    expect(sender.sent.map((email) => email.to)).toEqual(["ben@example.com"]);
    expect(lines).toEqual([
      expect.objectContaining({
        level: 40,
        notificationId: refused.id,
        type: ADMIN_RESET,
        reason: "rejected",
      }),
    ]);
    expect(JSON.stringify(lines)).not.toContain("ola@example.com");
  });

  it("goes on with the others when a send throws", async () => {
    const { lines, send, sender } = setup();
    sender.results.set("ola@example.com", new Error("The connection broke"));

    await send([notification(recipient("ola")), notification(recipient("ben"))]);

    expect(sender.sent.map((email) => email.to)).toEqual(["ben@example.com"]);
    expect(lines).toEqual([expect.objectContaining({ level: 50, queue: "email" })]);
  });
});
