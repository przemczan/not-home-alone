import {
  memberHiddenEvent,
  memberShownEvent,
  placeChangedEvent,
  placeDeletedEvent,
  positionChangedEvent,
  type LocationLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { LocationChanges } from "../../ports/location-changes.ts";

/** Only the viewer's own screens: what one member is shown of another is theirs alone. */
function onlyViewer(viewerId: string): PublishOptions {
  return { audience: { kind: "members", memberIds: [viewerId] } };
}

/** Everyone with view on the module: places are shared items. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/** Sends the changes to who sees whom, and to places, to open screens as the module's live events. */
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
}
