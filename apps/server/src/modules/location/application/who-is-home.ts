import {
  homeOrAwayOf,
  isEveryoneOut,
  type HomeOrAwayNow,
  type Whereabouts,
} from "../domain/home-or-away.ts";
import { isClearlyOutside, mayBeInside } from "../domain/place-presence.ts";
import type { StoredPlace } from "../domain/places.ts";
import type { Position } from "../domain/positions.ts";
import type { Clock } from "../ports/clock.ts";
import type { HomeOrAwayChoiceRepository } from "../ports/home-or-away-choice-repository.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { PlacePresenceRepository, PlaceRepository } from "../ports/place-repository.ts";
import type { PhoneStateRepository, PositionRepository } from "../ports/position-repository.ts";
import type { FamilySharing, FamilySnapshot } from "./family-sharing.ts";

/** A member who let connections know when they are home, and what connections are told now. */
export interface HomeOrAwaySharer {
  readonly memberId: string;
  readonly state: HomeOrAwayNow["state"];
}

export interface WhoIsHomeDependencies {
  readonly sharing: FamilySharing;
  readonly choices: HomeOrAwayChoiceRepository;
  readonly positions: PositionRepository;
  readonly phoneStates: PhoneStateRepository;
  readonly places: PlaceRepository;
  readonly presence: PlacePresenceRepository;
  /** Whether Location is switched on for the family now. */
  readonly isOn: () => boolean;
  readonly clock: Clock;
}

/**
 * Reads who is home as connections are told it (docs/integrations/home-assistant.md#home-or-away):
 * only for the members who chose it, so nothing here names or counts anyone else.
 */
export class WhoIsHome {
  readonly #dependencies: WhoIsHomeDependencies;

  constructor(dependencies: WhoIsHomeDependencies) {
    this.#dependencies = dependencies;
  }

  /** What connections are told of the member once they let them know. */
  of(familyId: string, member: NamedLocationMember): HomeOrAwayNow {
    const snapshot = this.#dependencies.sharing.read(familyId);
    return this.#stateOf(familyId, member, snapshot, this.#home(familyId));
  }

  /** The members who chose it; `unknown` each while Location is switched off. */
  sharers(familyId: string): readonly HomeOrAwaySharer[] {
    const { sharing, choices, isOn } = this.#dependencies;
    const chosen = choices.chosenBy(familyId);
    if (chosen.size === 0) return [];
    const on = isOn();
    const snapshot = sharing.read(familyId);
    const home = this.#home(familyId);
    return snapshot.members
      .filter((member) => chosen.has(member.memberId))
      .map((member) => ({
        memberId: member.memberId,
        state: on ? this.#stateOf(familyId, member, snapshot, home).state : "unknown",
      }));
  }

  /** What a connection reads. */
  execute(familyId: string): {
    readonly members: HomeOrAwaySharer[];
    readonly everyoneOut: boolean;
  } {
    const members = [...this.sharers(familyId)];
    return { members, everyoneOut: isEveryoneOut(members) };
  }

  #home(familyId: string): StoredPlace | undefined {
    return this.#dependencies.places.list(familyId).find((place) => place.isHome);
  }

  #stateOf(
    familyId: string,
    member: NamedLocationMember,
    snapshot: FamilySnapshot,
    home: StoredPlace | undefined,
  ): HomeOrAwayNow {
    const { positions, phoneStates, clock } = this.#dependencies;
    const { memberId } = member;
    const latest = positions.latestOf(familyId, memberId);
    return homeOrAwayOf(
      member,
      snapshot.sharingOf(memberId),
      snapshot.members,
      {
        latest,
        phone: phoneStates.find(familyId, memberId),
        home: this.#fromHome(familyId, memberId, latest, home),
      },
      clock.now(),
    );
  }

  #fromHome(
    familyId: string,
    memberId: string,
    latest: Position | undefined,
    home: StoredPlace | undefined,
  ): Whereabouts["home"] {
    if (home === undefined) return "not-marked";
    const places = this.#dependencies.presence.of(familyId, memberId);
    const wasInside = places.some(({ placeId }) => placeId === home.id);
    // An approximate position never ends a presence, but one far away does say they aren't home.
    if (wasInside && (latest === undefined || !isClearlyOutside(latest, home))) return "inside";
    return latest !== undefined && mayBeInside(latest, home) ? "unsure" : "outside";
  }
}
