import type { TextWriter } from "../../../platform/modules/index.ts";
import type { Document } from "../domain/document.ts";

/**
 * Who wrote a document's texts, as the reader's assistant is told: its owner, or for the reader's
 * own document whoever changed it last, as anyone it is shared with who has edit may.
 */
export function writerOf(
  { ownerId, updatedBy }: Pick<Document, "ownerId" | "updatedBy">,
  readerId: string,
): TextWriter {
  return { kind: "member", memberId: ownerId === readerId ? (updatedBy ?? ownerId) : ownerId };
}
