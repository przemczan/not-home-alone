import { EmailNotSet, InvitationHasNoEmail, InvitationNotFound } from "../domain/errors.ts";
import { invitationUrl, isUsable } from "../domain/invitation.ts";
import { mayInvite } from "../domain/member.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";
import type { CreatedInvitation, InvitationEmailing } from "./invitation-emailing.ts";

/**
 * An admin sends an open invitation's email again (docs/accounts-and-access/decisions/0004-joining.md).
 * Only its token's hash is kept, so it gets a new link and the old one stops working; the new link
 * is answered too, so it can still be copied if sending fails.
 */
export class SendInvitationEmail {
  readonly #invitations: InvitationRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #emailing: InvitationEmailing;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly emailing: InvitationEmailing;
  }) {
    this.#invitations = dependencies.invitations;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#emailing = dependencies.emailing;
  }

  /**
   * Throws `EmailNotSet` while no mail server is set, `InvitationNotFound` for one that isn't open,
   * and `InvitationHasNoEmail` for one without an email; the old link keeps working in each case.
   */
  async execute(
    actor: Actor,
    invitationId: string,
    origin: AuditOrigin,
  ): Promise<CreatedInvitation> {
    assertAllowed(actor, mayInvite);
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);
    if (!this.#emailing.isSet()) throw new EmailNotSet();
    const open = this.#invitations.findById(actor.familyId, invitationId);
    if (open === undefined || !isUsable(open, now)) throw new InvitationNotFound();
    if (open.email === null) throw new InvitationHasNoEmail();
    const token = this.#tokens.newToken();
    const renewed = this.#invitations.renewToken(
      actor.familyId,
      invitationId,
      this.#tokens.hashOf(token),
      now,
    );
    if (renewed === undefined) throw new InvitationNotFound();
    const sent = await this.#emailing.send(actor, renewed, token, origin);
    return { ...sent, url: invitationUrl(this.#publicOrigin, token) };
  }
}
