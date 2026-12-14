import {
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemDeletedEvent,
  checklistItemMovedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  folderDeletedEvent,
  folderSavedEvent,
  noteCreatedEvent,
  noteDeletedEvent,
  noteFiledEvent,
  noteHiddenEvent,
  noteRecolouredEvent,
  noteSavedEvent,
  noteShownEvent,
  type NotesLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { Folder } from "../../domain/folder.ts";
import type { Note } from "../../domain/note.ts";
import type { NoteChanges } from "../../ports/note-changes.ts";

const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * Who hears of a change to the note: its owner alone while it is private, everyone with view once
 * it is shared. Chosen when the event is published, from the note as it is then.
 */
function audienceOf(note: Note): PublishOptions {
  if (note.shared) return everyoneWithView;
  return onlyMember(note.ownerId);
}

/** Only the member's own devices: their folders and filing are theirs alone. */
function onlyMember(memberId: string): PublishOptions {
  return { audience: { kind: "members", memberIds: [memberId] } };
}

/** Sends the module's changes to open screens as its live events. */
export class LiveNoteChanges implements NoteChanges {
  readonly #events: LiveEvents<NotesLiveEvent>;

  constructor(events: LiveEvents<NotesLiveEvent>) {
    this.#events = events;
  }

  noteCreated(note: Note): void {
    this.#events.publish({ type: noteCreatedEvent.type, noteId: note.id }, audienceOf(note));
  }

  noteSaved(note: Note): void {
    this.#events.publish(
      {
        type: noteSavedEvent.type,
        noteId: note.id,
        savedBy: note.updatedBy,
        version: note.version,
      },
      audienceOf(note),
    );
  }

  /** Everyone with view, as the note now shows for them. */
  noteShown(note: Note): void {
    this.#events.publish({ type: noteShownEvent.type, noteId: note.id }, everyoneWithView);
  }

  /** Everyone with view, as the note leaves the other members' screens. */
  noteHidden(note: Note): void {
    this.#events.publish({ type: noteHiddenEvent.type, noteId: note.id }, everyoneWithView);
  }

  /** Whoever saw the note before it was deleted. */
  noteDeleted(note: Note): void {
    this.#events.publish({ type: noteDeletedEvent.type, noteId: note.id }, audienceOf(note));
  }

  noteRecoloured(note: Note): void {
    this.#events.publish({ type: noteRecolouredEvent.type, noteId: note.id }, audienceOf(note));
  }

  checklistItemAdded(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemAddedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  checklistItemChanged(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemChangedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  checklistItemTicked(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemTickedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  checklistItemUnticked(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemUntickedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  checklistItemMoved(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemMovedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  checklistItemDeleted(note: Note, itemId: string): void {
    this.#events.publish(
      { type: checklistItemDeletedEvent.type, noteId: note.id, itemId },
      audienceOf(note),
    );
  }

  noteFiled(noteId: string, memberId: string): void {
    this.#events.publish({ type: noteFiledEvent.type, noteId }, onlyMember(memberId));
  }

  folderSaved(folder: Folder): void {
    this.#events.publish(
      { type: folderSavedEvent.type, folderId: folder.id },
      onlyMember(folder.memberId),
    );
  }

  folderDeleted(folder: Folder): void {
    this.#events.publish(
      { type: folderDeletedEvent.type, folderId: folder.id },
      onlyMember(folder.memberId),
    );
  }
}
