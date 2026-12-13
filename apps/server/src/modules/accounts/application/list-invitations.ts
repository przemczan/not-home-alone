import type { Invitation } from "../domain/invitation.ts";
import { mayInvite } from "../domain/member.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import { assertAllowed, type Actor } from "./actor.ts";

/** The family's open invitations, newest first, for an admin. */
export class ListInvitations {
  readonly #invitations: InvitationRepository;
  readonly #clock: Clock;

  constructor(dependencies: { readonly invitations: InvitationRepository; readonly clock: Clock }) {
    this.#invitations = dependencies.invitations;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor): Invitation[] {
    assertAllowed(actor, mayInvite);
    return this.#invitations.listOpen(actor.familyId, this.#clock.now());
  }
}
