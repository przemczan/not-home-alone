import type { NoteMember } from "../domain/note.ts";

/** The signed-in member who reads or changes the notes, in their family. */
export interface Actor extends NoteMember {
  readonly familyId: string;
}
