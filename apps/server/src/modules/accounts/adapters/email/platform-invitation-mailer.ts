import type { Language } from "@nothomealone/translations";
import type { Email } from "../../../../platform/email/index.ts";
import type { FamilyProfile } from "../../ports/family-profile.ts";
import type { EmailDelivery } from "../../ports/email-delivery.ts";
import type { InvitationEmail, InvitationMailer } from "../../ports/invitation-mailer.ts";

/**
 * Renders an invitation in the platform's shared email layout and sends it with the platform's
 * mail sender (docs/architecture/decisions/0020-email.md).
 */
export class PlatformInvitationMailer implements InvitationMailer {
  readonly #email: Email;
  readonly #family: Pick<FamilyProfile, "current">;
  readonly #defaultLanguage: Language;

  constructor(dependencies: {
    readonly email: Email;
    /** The family's time zone, which the invitation's expiry is written in. */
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

  async send(invitation: InvitationEmail): Promise<EmailDelivery> {
    const language = invitation.language ?? this.#defaultLanguage;
    const expiresAt = new Intl.DateTimeFormat(language, {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: this.#family.current().timeZone,
    }).format(invitation.expiresAt);
    const rendered = this.#email.layout.render(
      {
        namespace: "email",
        subjectKey: "invitation.subject",
        paragraphKeys: [`invitation.body.${invitation.role}`, "invitation.expires"],
        params: { inviterName: invitation.inviterName, expiresAt },
        button: { labelKey: "invitation.button", path: invitation.joinPath },
        footer: { whyKey: "invitation.why" },
      },
      language,
    );
    const result = await this.#email.sender.send({ to: invitation.to, ...rendered });
    if (result.sent) return { status: "sent" };
    if (result.reason === "not-set") return { status: "not-set" };
    return { status: "failed", reason: result.reason };
  }
}
