import {
  mapChangedEvent,
  memberArrivedAtPlaceEvent,
  memberHiddenEvent,
  memberLeftPlaceEvent,
  memberShownEvent,
  ownLocationChangedEvent,
  placeChangedEvent,
  placeDeletedEvent,
  positionChangedEvent,
  remindersChangedEvent,
  type LocationLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import { connectionEventEnd } from "../../domain/connection-places.ts";
import type { LocationChanges } from "../../ports/location-changes.ts";

/** Only the viewer's own screens: what one member is shown of another is theirs alone. */
function onlyViewer(viewerId: string): PublishOptions {
  return { audience: { kind: "members", memberIds: [viewerId] } };
}

/** Everyone with view on the module: places and the map are the family's, shared by all. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * Only the connections that may know, while the member lets them, the place is ticked and the
 * position taken `at` is new enough.
 */
function connectionsKnowing(memberId: string, placeId: string, at: Date): PublishOptions {
  return {
    audience: { kind: "connections", memberId, placeId, until: connectionEventEnd(at) },
  };
}

/**
 * Sends the changes to who sees whom, to places and to the map, to open screens, and who arrives
 * at a ticked place or leaves it to connections, as the module's live events.
 */
export class LiveLocationChanges implements LocationChanges {
  readonly #events: LiveEvents<LocationLiveEvent>;

  constructor(events: LiveEvents<LocationLiveEvent>) {
    this.#events = events;
  }

  memberShown(viewerId: string, memberId: string): void {
    this.#events.publish({ type: memberShownEvent.type, memberId }, onlyViewer(viewerId));
  }

  memberHidden(viewerId: string, memberId: string): void {
    this.#events.publish({ type: memberHiddenEvent.type, memberId }, onlyViewer(viewerId));
  }

  positionChanged(viewerIds: Iterable<string>, memberId: string): void {
    const memberIds = [...viewerIds];
    if (memberIds.length === 0) return;
    this.#events.publish(
      { type: positionChangedEvent.type, memberId },
      { audience: { kind: "members", memberIds } },
    );
  }

  placeChanged(placeId: string): void {
    this.#events.publish({ type: placeChangedEvent.type, placeId }, everyoneWithView);
  }

  placeDeleted(placeId: string): void {
    this.#events.publish({ type: placeDeletedEvent.type, placeId }, everyoneWithView);
  }

  remindersChanged(ownerId: string): void {
    this.#events.publish({ type: remindersChangedEvent.type }, onlyViewer(ownerId));
  }

  ownLocationChanged(memberId: string): void {
    this.#events.publish({ type: ownLocationChangedEvent.type }, onlyViewer(memberId));
    // App 0.13.0 knows only this one, and asks again what to send for.
    this.remindersChanged(memberId);
  }

  mapChanged(): void {
    this.#events.publish({ type: mapChangedEvent.type }, everyoneWithView);
  }

  memberArrivedAtPlace(memberId: string, placeId: string, at: Date): void {
    this.#events.publish(
      { type: memberArrivedAtPlaceEvent.type, memberId, placeId },
      connectionsKnowing(memberId, placeId, at),
    );
  }

  memberLeftPlace(memberId: string, placeId: string, at: Date): void {
    this.#events.publish(
      { type: memberLeftPlaceEvent.type, memberId, placeId },
      connectionsKnowing(memberId, placeId, at),
    );
  }
}
