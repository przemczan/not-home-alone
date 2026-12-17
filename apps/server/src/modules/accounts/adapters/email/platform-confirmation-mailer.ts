import type { Language } from "@nothomealone/translations";
import type { Email } from "../../../../platform/email/index.ts";
import { memberTimeZone } from "../../domain/time-zone.ts";
import type { ConfirmationEmail, ConfirmationMailer } from "../../ports/confirmation-mailer.ts";
import type { EmailDelivery } from "../../ports/email-delivery.ts";
import type { FamilyProfile } from "../../ports/family-profile.ts";

/**
 * Renders an email confirmation link in the platform's shared email layout and sends it with the
 * platform's mail sender (docs/architecture/decisions/0020-email.md).
 */
export class PlatformConfirmationMailer implements ConfirmationMailer {
  readonly #email: Email;
  readonly #family: Pick<FamilyProfile, "current">;
  readonly #defaultLanguage: Language;

  constructor(dependencies: {
    readonly email: Email;
    /** The family's time zone, which the link's expiry is written in for a member without one. */
    readonly family: Pick<FamilyProfile, "current">;
    readonly defaultLanguage: Language;
  }) {
    this.#email = dependencies.email;
    this.#family = dependencies.family;
    this.#defaultLanguage = dependencies.defaultLanguage;
  }

  isSet(): boolean {
    return this.#email.sender.isSet();
  }

  async sendConfirmationLink(confirmation: ConfirmationEmail): Promise<EmailDelivery> {
    const language = confirmation.language ?? this.#defaultLanguage;
    const expiresAt = new Intl.DateTimeFormat(language, {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: memberTimeZone(confirmation, this.#family.current().timeZone),
    }).format(confirmation.expiresAt);
    const rendered = this.#email.layout.render(
      {
        namespace: "email",
        subjectKey: "emailConfirmation.subject",
        paragraphKeys: ["emailConfirmation.body", "emailConfirmation.expires"],
        params: { expiresAt },
        button: { labelKey: "emailConfirmation.button", path: confirmation.confirmPath },
        footer: { whyKey: "emailConfirmation.why" },
      },
      language,
    );
    const result = await this.#email.sender.send({ to: confirmation.to, ...rendered });
    if (result.sent) return { status: "sent" };
    if (result.reason === "not-set") return { status: "not-set" };
    return { status: "failed", reason: result.reason };
  }
}
