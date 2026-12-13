import { InvitationInvalid } from "../domain/errors.ts";
import { isUsable, type Invitation } from "../domain/invitation.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";

/** Finds the invitation a token opens, if it is still open: unused, unrevoked and unexpired. */
export class InspectInvitation {
  readonly #invitations: InvitationRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
  }) {
    this.#invitations = dependencies.invitations;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
  }

  /** Throws `InvitationInvalid` for one that can't be used, whatever the reason. */
  execute(familyId: string, token: string): Invitation {
    const invitation = this.#invitations.findByTokenHash(familyId, this.#tokens.hashOf(token));
    if (invitation === undefined || !isUsable(invitation, this.#clock.now())) {
      throw new InvitationInvalid();
    }
    return invitation;
  }
}
