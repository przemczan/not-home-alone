import {
  canShare,
  isChildWithoutControl,
  type LocationMember,
  type SharingSettings,
} from "../domain/who-sees-whom.ts";
import type { Connections } from "../ports/connections.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";

/**
 * Whether a member's phone sends their location for connections, whether they share or not
 * (docs/integrations/decisions/0008-places-for-connections.md#when-the-phone-sends-for-it): while
 * they allow it, a place is ticked and something asks.
 */
export class ConnectionSending {
  readonly #choices: Pick<ConnectionsChoiceRepository, "of">;
  readonly #places: Pick<PlaceRepository, "list">;
  readonly #connections: Connections;

  constructor(dependencies: {
    readonly choices: Pick<ConnectionsChoiceRepository, "of">;
    readonly places: Pick<PlaceRepository, "list">;
    readonly connections: Connections;
  }) {
    this.#choices = dependencies.choices;
    this.#places = dependencies.places;
    this.#connections = dependencies.connections;
  }

  /** Since when positions count for it, or null while the phone has nothing to send for it. */
  since(familyId: string, member: LocationMember, settings: SharingSettings): Date | null {
    if (!canShare(member) || isChildWithoutControl(member, settings)) return null;
    const { mayKnow, withoutSharingSince } = this.#choices.of(familyId, member.memberId);
    if (!mayKnow || withoutSharingSince === null) return null;
    const isNeeded =
      this.#places.list(familyId).some((place) => place.connectionsMayKnow) &&
      this.#connections.thatMayKnowWhoIsHome().length > 0;
    return isNeeded ? withoutSharingSince : null;
  }
}
