import { randomUUID } from "node:crypto";
import { PlaceDeletionNotAllowed, PlaceNotFound, PlaceTickNotAllowed } from "../domain/errors.ts";
import {
  alertsToStore,
  byName,
  changedPlace,
  mayDeletePlace,
  movesTheEdge,
  type PlaceAlert,
  type PlaceChange,
  type PlaceDeleter,
  type PlaceIcon,
  type StoredPlace,
} from "../domain/places.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { ConnectionsNews, LocationNotifications } from "../ports/location-notifications.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceAlertRepository, PlaceRepository } from "../ports/place-repository.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionTrack } from "./connection-track.ts";
import { allowedViewerIds, memberOf } from "./own-sharing.ts";
import type { OwnTrack } from "./own-track.ts";
import type { PlacePresence } from "./place-presence.ts";

/** What the places' services work with. */
export interface PlacesDependencies {
  readonly members: Members;
  readonly places: PlaceRepository;
  readonly alerts: PlaceAlertRepository;
  readonly choices: Pick<ConnectionsChoiceRepository, "chosenBy">;
  readonly presence: PlacePresence;
  readonly ownTrack: OwnTrack;
  readonly connectionTrack: ConnectionTrack;
  readonly reminders: Pick<ReminderRepository, "forgetNotYetToldAt">;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly notifications: LocationNotifications;
  readonly clock: Clock;
}

/** A place to add, by its pin, radius and icon. */
export interface NewPlace {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusM: number;
  readonly icon: PlaceIcon;
}

/** The family's places, by name, which everyone with view or edit sees (docs/location/places.md). */
export class ListPlaces {
  readonly #places: PlaceRepository;

  constructor(dependencies: Pick<PlacesDependencies, "places">) {
    this.#places = dependencies.places;
  }

  execute(actor: Actor): readonly StoredPlace[] {
    return byName(this.#places.list(actor.familyId));
  }
}

/**
 * Adds a place, created by the caller. It turns on no alerts; who is inside it already is set from
 * each member's newest position, without alerts (location 0009).
 */
export class AddPlace {
  readonly #dependencies: PlacesDependencies;

  constructor(dependencies: PlacesDependencies) {
    this.#dependencies = dependencies;
  }

  execute(actor: Actor, request: NewPlace): StoredPlace {
    const { places, transactions, changes, clock } = this.#dependencies;
    const place: StoredPlace = {
      id: randomUUID(),
      name: request.name,
      latitude: request.latitude,
      longitude: request.longitude,
      radiusM: request.radiusM,
      icon: request.icon,
      createdBy: actor.memberId,
      connectionsMayKnow: false,
    };
    transactions.run(() => {
      places.add(actor.familyId, place, clock.now());
      settle(this.#dependencies, actor.familyId, place);
    });
    changes.placeChanged(place.id);
    return place;
  }
}

/**
 * Renames a place, moves its pin, changes its radius or its icon. Who is inside it follows at once,
 * without alerts; when a ticked place moves, the members who let connections know are told.
 */
export class ChangePlace {
  readonly #dependencies: PlacesDependencies;

  constructor(dependencies: PlacesDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `PlaceNotFound` for an unknown place. */
  async execute(actor: Actor, placeId: string, change: PlaceChange): Promise<StoredPlace> {
    const { places, transactions, changes, clock } = this.#dependencies;
    const { changed, moved } = transactions.run(() => {
      const place = places.find(actor.familyId, placeId);
      if (place === undefined) throw new PlaceNotFound();
      const after = changedPlace(place, change);
      places.change(actor.familyId, after, clock.now());
      const edgeMoved = movesTheEdge(place, after);
      if (edgeMoved) settle(this.#dependencies, actor.familyId, after);
      return { changed: after, moved: edgeMoved };
    });
    changes.placeChanged(changed.id);
    if (changed.connectionsMayKnow && moved) {
      await tellOfTickedPlace(this.#dependencies, actor, "place-moved", changed);
    }
    return changed;
  }
}

/**
 * Sets who is inside a place just added, moved or resized, on every track: nobody arrived or left,
 * so no alert goes and no reminder comes.
 */
function settle(
  { presence, ownTrack, connectionTrack, reminders }: PlacesDependencies,
  familyId: string,
  place: StoredPlace,
): void {
  presence.settle(familyId, place);
  ownTrack.settle(familyId, place);
  connectionTrack.settle(familyId, place);
  reminders.forgetNotYetToldAt(familyId, place.id);
}

/** Deletes a place for the whole family, with everyone's alerts for it and presence in it. */
export class DeletePlace {
  readonly #dependencies: PlacesDependencies;

  constructor(dependencies: PlacesDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Throws `PlaceNotFound` for an unknown place, `PlaceDeletionNotAllowed` for a caller who is
   * neither its creator, a Parent nor an admin.
   */
  async execute(actor: Actor & PlaceDeleter, placeId: string): Promise<void> {
    const { places, transactions, changes, notifications } = this.#dependencies;
    const deleted = transactions.run(() => {
      const place = places.find(actor.familyId, placeId);
      if (place === undefined) throw new PlaceNotFound();
      if (!mayDeletePlace(place, actor)) throw new PlaceDeletionNotAllowed();
      places.delete(actor.familyId, placeId);
      return place;
    });
    changes.placeDeleted(placeId);
    notifications.placeDeleted(placeId);
    if (deleted.connectionsMayKnow) {
      await tellOfTickedPlace(this.#dependencies, actor, "place-deleted", deleted);
    }
  }
}

/**
 * Ticks the places connections may know about
 * (docs/integrations/decisions/0008-places-for-connections.md#the-tick-on-a-place). For a Parent
 * alone; the members who let connections know are told, and connections hear no event.
 */
export class TickPlaceForConnections {
  readonly #dependencies: PlacesDependencies;

  constructor(dependencies: PlacesDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `PlaceTickNotAllowed` for a caller who isn't a Parent, `PlaceNotFound` for no place. */
  async execute(actor: Actor, placeId: string, connectionsMayKnow: boolean): Promise<StoredPlace> {
    const { members, places, transactions, changes, clock } = this.#dependencies;
    if (memberOf(members, actor).role !== "parent") throw new PlaceTickNotAllowed();
    const before = transactions.run(() => {
      const place = places.find(actor.familyId, placeId);
      if (place === undefined) throw new PlaceNotFound();
      if (place.connectionsMayKnow !== connectionsMayKnow) {
        places.setConnectionsMayKnow(actor.familyId, placeId, connectionsMayKnow, clock.now());
      }
      return place;
    });
    if (before.connectionsMayKnow === connectionsMayKnow) return before;
    const after = { ...before, connectionsMayKnow };
    changes.placeChanged(placeId);
    const kind = connectionsMayKnow ? "place-ticked" : "place-unticked";
    await tellOfTickedPlace(this.#dependencies, actor, kind, after);
    return after;
  }
}

/** Tells the members who let connections know, but not whoever did it, what became of the place. */
async function tellOfTickedPlace(
  { members, choices, notifications }: PlacesDependencies,
  actor: Actor,
  kind: Extract<ConnectionsNews, { readonly placeName: string }>["kind"],
  place: StoredPlace,
): Promise<void> {
  const recipientIds = [...choices.chosenBy(actor.familyId)].filter(
    (memberId) => memberId !== actor.memberId,
  );
  const memberName = memberOf(members, actor).displayName;
  await notifications.connectionsNews({ kind, memberName, placeName: place.name }, recipientIds);
}

/** The caller's own arrive and leave alerts. */
export class GetPlaceAlerts {
  readonly #alerts: PlaceAlertRepository;

  constructor(dependencies: Pick<PlacesDependencies, "alerts">) {
    this.#alerts = dependencies.alerts;
  }

  execute(actor: Actor): readonly PlaceAlert[] {
    return this.#alerts.listOf(actor.familyId, actor.memberId);
  }
}

/**
 * Replaces the caller's alerts with the whole list, answering it as stored: one with neither arrive
 * nor leave on isn't kept. An alert about a member who doesn't share with the caller now is kept,
 * and sends nothing until they share again (location 0009).
 */
export class SetPlaceAlerts {
  readonly #dependencies: PlacesDependencies;

  constructor(dependencies: PlacesDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Throws `InvalidPlaceAlerts` for a place and a person named twice, `LocationMemberNotAllowed`
   * for a member who is unknown, removed, without view or edit or the caller, and `PlaceNotFound`
   * for an unknown place. A member the list as saved names already is kept unchecked, as the
   * sharing list's are, so the list sent back as read is never refused for them.
   */
  execute(actor: Actor, alerts: readonly PlaceAlert[]): readonly PlaceAlert[] {
    const { members, places, transactions } = this.#dependencies;
    const toStore = alertsToStore(alerts);
    return transactions.run(() => {
      const caller = memberOf(members, actor);
      const saved = this.#dependencies.alerts.listOf(actor.familyId, actor.memberId);
      allowedViewerIds(
        members,
        caller,
        alerts.map((alert) => alert.memberId),
        saved.map((alert) => alert.memberId),
      );
      const known = new Set(places.list(actor.familyId).map((place) => place.id));
      if (alerts.some((alert) => !known.has(alert.placeId))) throw new PlaceNotFound();
      this.#dependencies.alerts.replace(actor.familyId, actor.memberId, toStore);
      return this.#dependencies.alerts.listOf(actor.familyId, actor.memberId);
    });
  }
}
