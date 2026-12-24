import type { DocumentReader } from "../domain/access.ts";

/** The signed-in member who reads or changes documents, in their family. */
export interface Actor extends Omit<DocumentReader, "permission"> {
  readonly familyId: string;
}
