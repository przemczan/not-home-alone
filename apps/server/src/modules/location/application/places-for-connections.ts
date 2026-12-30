import {
  phoneNotSending,
  stateAtPlace,
  unknownReason,
  type AtPlaceState,
  type UnknownReason,
} from "../domain/connection-places.ts";
import { byName, type StoredPlace } from "../domain/places.ts";
import {
  canShare,
  isChildWithoutControl,
  locationState,
  ownSharingState,
  type LocationMember,
} from "../domain/who-sees-whom.ts";
import type { AppSessions } from "../ports/app-sessions.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { PhoneStateRepository } from "../ports/position-repository.ts";
import type { ReminderPhoneRepository } from "../ports/reminder-repository.ts";
import type { ConnectionTrack } from "./connection-track.ts";
import type { FamilySharing, FamilySnapshot } from "./family-sharing.ts";

export interface MemberAtPlace {
  readonly placeId: string;
  readonly state: AtPlaceState;
}

/** What connections are told of one member. */
export interface ToldOfMember {
  /** Every ticked place, by name. */
  readonly places: readonly MemberAtPlace[];
  /** Why every place is `unknown`; for whoever chooses, never for connections. */
  readonly unknownBecause: UnknownReason | null;
}

export interface PlacesForConnectionsDependencies {
  readonly sharing: FamilySharing;
  readonly choices: ConnectionsChoiceRepository;
  readonly track: Pick<ConnectionTrack, "whereaboutsOf">;
  readonly phoneStates: PhoneStateRepository;
  readonly phones: Pick<ReminderPhoneRepository, "list">;
  readonly appSessions: AppSessions;
  readonly places: Pick<PlaceRepository, "list">;
  /** Whether Location is switched on for the family now. */
  readonly isOn: () => boolean;
  readonly clock: Clock;
}

/**
 * Reads which ticked places the members are at, as connections are told it
 * (docs/integrations/decisions/0008-places-for-connections.md#what-a-connection-reads): only for
 * the members who chose it, and only for ticked places, so nothing here names or counts any other.
 */
export class PlacesForConnections {
  readonly #dependencies: PlacesForConnectionsDependencies;

  constructor(dependencies: PlacesForConnectionsDependencies) {
    this.#dependencies = dependencies;
  }

  /** The ticked places, by name. */
  ticked(familyId: string): readonly StoredPlace[] {
    return byName(
      this.#dependencies.places.list(familyId).filter((place) => place.connectionsMayKnow),
    );
  }

  /** What connections are told of the member once they let them know. */
  toldOf(familyId: string, member: LocationMember): ToldOfMember {
    const snapshot = this.#dependencies.sharing.read(familyId);
    return this.#toldOf(familyId, member, snapshot, this.ticked(familyId));
  }

  /** What a connection reads; every place `unknown` for everyone while Location is switched off. */
  execute(familyId: string): {
    readonly places: readonly StoredPlace[];
    readonly members: readonly {
      readonly memberId: string;
      readonly places: readonly MemberAtPlace[];
    }[];
  } {
    const { sharing, choices, isOn } = this.#dependencies;
    const places = this.ticked(familyId);
    const chosen = choices.chosenBy(familyId);
    const snapshot = sharing.read(familyId);
    const on = isOn();
    const members = snapshot.members
      .filter((member) => chosen.has(member.memberId))
      .map((member) => ({
        memberId: member.memberId,
        places: on ? this.#toldOf(familyId, member, snapshot, places).places : allUnknown(places),
      }));
    return { places, members };
  }

  #toldOf(
    familyId: string,
    member: LocationMember,
    snapshot: FamilySnapshot,
    places: readonly StoredPlace[],
  ): ToldOfMember {
    const { choices, track, phoneStates, clock } = this.#dependencies;
    const { memberId } = member;
    const now = clock.now();
    const memberSharing = snapshot.sharingOf(memberId);
    const { latest, insideIds } = track.whereaboutsOf(familyId, memberId);
    const unknownBecause = unknownReason(
      {
        isAnyPlaceTicked: places.length > 0,
        canSend: canShare(member),
        isOn: locationState(member, memberSharing, now) === "on",
        isSharing: ownSharingState(member, memberSharing, snapshot.members, now) === "on",
        withoutSharing:
          !isChildWithoutControl(member, memberSharing.settings) &&
          choices.of(familyId, memberId).withoutSharingSince !== null,
        phoneNotSending: this.#phoneNotSending(familyId, memberId),
        latest,
        phone: phoneStates.find(familyId, memberId),
      },
      now,
    );
    if (unknownBecause !== null || latest === undefined) {
      return { places: allUnknown(places), unknownBecause };
    }
    return {
      places: places.map((place) => ({
        placeId: place.id,
        state: stateAtPlace(latest, insideIds.has(place.id), place),
      })),
      unknownBecause: null,
    };
  }

  #phoneNotSending(familyId: string, memberId: string): ReturnType<typeof phoneNotSending> {
    const live = new Set(this.#dependencies.appSessions.liveOf(memberId));
    return phoneNotSending(
      live.size,
      this.#dependencies.phones.list(familyId).filter((phone) => live.has(phone.sessionId)),
    );
  }
}

function allUnknown(places: readonly StoredPlace[]): readonly MemberAtPlace[] {
  return places.map((place) => ({ placeId: place.id, state: "unknown" }));
}
