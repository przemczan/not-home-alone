import {
  documentChangedEvent,
  documentCreatedEvent,
  documentDeletedEvent,
  documentHiddenEvent,
  documentShownEvent,
  type DocumentsLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents } from "../../../../platform/live-updates/live-events.ts";
import type { DocumentChanges } from "../../ports/document-changes.ts";

/**
 * Sends the module's changes to open screens as its live events, always to a list of members and
 * never to the whole module, as an event tells that the document exists.
 */
export class LiveDocumentChanges implements DocumentChanges {
  readonly #events: LiveEvents<DocumentsLiveEvent>;

  constructor(events: LiveEvents<DocumentsLiveEvent>) {
    this.#events = events;
  }

  documentCreated(documentId: string, memberIds: readonly string[]): void {
    this.#publish(documentCreatedEvent.type, documentId, memberIds);
  }

  documentChanged(documentId: string, memberIds: readonly string[]): void {
    this.#publish(documentChangedEvent.type, documentId, memberIds);
  }

  documentShown(documentId: string, memberIds: readonly string[]): void {
    this.#publish(documentShownEvent.type, documentId, memberIds);
  }

  documentHidden(documentId: string, memberIds: readonly string[]): void {
    this.#publish(documentHiddenEvent.type, documentId, memberIds);
  }

  documentDeleted(documentId: string, memberIds: readonly string[]): void {
    this.#publish(documentDeletedEvent.type, documentId, memberIds);
  }

  #publish(
    type: DocumentsLiveEvent["type"],
    documentId: string,
    memberIds: readonly string[],
  ): void {
    if (memberIds.length === 0) return;
    this.#events.publish({ type, documentId }, { audience: { kind: "members", memberIds } });
  }
}
