import { emailSettingsRoutes, problemTypes, type MailServer } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { recordSettingsChange, type SettingsChange } from "../audit/settings-changes.ts";
import type { AuditLog } from "../audit/audit-log.ts";
import type { Clock } from "../clock.ts";
import { HttpProblem } from "../http/problems.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { EmailLayout } from "./email-layout.ts";
import type { EmailSettings } from "./email-settings.ts";
import type { MailSender } from "./mail-sender.ts";

/** Send test email reaches outside the server: a few a minute per admin is plenty to try a fix. */
export const TEST_EMAIL_LIMITS: readonly RateLimitRule[] = [{ limit: 5, windowMs: 60_000 }];

export interface EmailSettingsHandlersDependencies {
  readonly emailSettings: EmailSettings;
  readonly sender: MailSender;
  readonly layout: EmailLayout;
  /** The member's language, the instance's default when they chose none. */
  readonly languageOf: (memberId: string) => Language;
  /** Where each change is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
  readonly clock: Clock;
}

/**
 * The handlers of Settings › Email (docs/installation/decisions/0024-smtp-settings.md): the mail
 * server, never its password, and Send test email. A change applies to the next email, as the
 * sender reads the settings at each send.
 */
export function createEmailSettingsHandlers(
  dependencies: EmailSettingsHandlersDependencies,
): RouteHandlers {
  const { emailSettings, sender, layout, languageOf, auditLog } = dependencies;
  const testEmailLimiter = new RateLimiter(TEST_EMAIL_LIMITS, dependencies.clock);

  return {
    ...handle(emailSettingsRoutes.getEmailSettings, () => ({
      status: 200,
      body: { mailServer: emailSettings.current() },
    })),
    ...handle(emailSettingsRoutes.changeEmailSettings, ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      const before = emailSettings.current();
      const after = emailSettings.change(body.mailServer, context.caller.memberId);
      recordSettingsChange(auditLog, context, {
        setting: "email",
        before: auditedValues(before),
        after: auditedValues(after),
        passwordChanged: typeof body.mailServer?.password === "string",
      });
      return { status: 200, body: { mailServer: after } };
    }),
    ...handle(emailSettingsRoutes.sendTestEmail, async ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      const { memberId } = context.caller;
      testEmailLimiter.assertAllowed(
        memberId,
        "Send test email runs 5 times a minute. Try again in a minute.",
      );
      testEmailLimiter.record(memberId);
      const email = layout.render(
        {
          namespace: "email",
          subjectKey: "test.subject",
          paragraphKeys: ["test.body"],
          footer: { whyKey: "test.why" },
        },
        languageOf(memberId),
      );
      const result = await sender.send({ to: body.to, ...email });
      if (result.sent) return { status: 204 };
      if (result.reason === "not-set") {
        throw new HttpProblem(409, problemTypes.emailNotSet, {
          detail: "No mail server is set; save one first.",
        });
      }
      throw new HttpProblem(502, problemTypes.emailSendingFailed, {
        detail: "The mail server didn't take the test email; the server's log says why.",
        reasons: [result.reason],
      });
    }),
  };
}

type AuditedEmailValues = Extract<SettingsChange, { setting: "email" }>["before"];

/** The settings as the audit log keeps them: whether a password is set, never the password. */
function auditedValues(mailServer: MailServer | null): AuditedEmailValues {
  return {
    host: mailServer?.host ?? null,
    port: mailServer?.port ?? null,
    security: mailServer?.security ?? null,
    username: mailServer?.username ?? null,
    passwordSet: mailServer?.passwordSet ?? false,
    senderAddress: mailServer?.senderAddress ?? null,
    senderName: mailServer?.senderName ?? null,
  };
}
