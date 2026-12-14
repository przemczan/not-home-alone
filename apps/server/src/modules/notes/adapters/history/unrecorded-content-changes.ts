import type { NoteContentChanges } from "../../ports/note-content-changes.ts";

/** Records nothing yet: version history (docs/notes/decisions/0004-version-history.md) comes later. */
export class UnrecordedContentChanges implements NoteContentChanges {
  contentChanged(): void {
    // Nothing to record until notes keep their versions.
  }
}
