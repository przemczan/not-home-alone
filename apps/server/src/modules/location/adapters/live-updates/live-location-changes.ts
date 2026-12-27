import {
  everyoneOutEvent,
  mapChangedEvent,
  memberGotHomeEvent,
  memberHiddenEvent,
  memberLeftHomeEvent,
  memberShownEvent,
  placeChangedEvent,
  placeDeletedEvent,
  positionChangedEvent,
  remindersChangedEvent,
  someoneHomeEvent,
  type LocationLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import { homeEventEnd } from "../../domain/home-or-away.ts";
import type { LocationChanges } from "../../ports/location-changes.ts";

/** Only the viewer's own screens: what one member is shown of another is theirs alone. */
function onlyViewer(viewerId: string): PublishOptions {
  return { audience: { kind: "members", memberIds: [viewerId] } };
}

/** Everyone with view on the module: places and the map are the family's, shared by all. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * Only the connections that may know who is home, while each of the members lets them and the
 * position taken `at` is new enough.
 */
function connectionsKnowing(about: readonly string[], at: Date): PublishOptions {
  return { audience: { kind: "home-or-away", about, until: homeEventEnd(at) } };
}

/**
 * Sends the changes to who sees whom, to places and to the map, to open screens, and who gets home
 * or leaves to connections, as the module's live events.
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

  mapChanged(): void {
    this.#events.publish({ type: mapChangedEvent.type }, everyoneWithView);
  }

  memberGotHome(memberId: string, at: Date): void {
    this.#events.publish(
      { type: memberGotHomeEvent.type, memberId },
      connectionsKnowing([memberId], at),
    );
  }

  memberLeftHome(memberId: string, at: Date): void {
    this.#events.publish(
      { type: memberLeftHomeEvent.type, memberId },
      connectionsKnowing([memberId], at),
    );
  }

  everyoneOut(sharerIds: readonly string[], at: Date): void {
    this.#events.publish({ type: everyoneOutEvent.type }, connectionsKnowing(sharerIds, at));
  }

  someoneHome(memberId: string, sharerIds: readonly string[], at: Date): void {
    this.#events.publish(
      { type: someoneHomeEvent.type, memberId },
      connectionsKnowing(sharerIds, at),
    );
  }
}
