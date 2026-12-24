import type { Actor } from "./actor.ts";
import type { SeenDocument, SeenDocuments } from "./seen-documents.ts";

/** One document the caller sees, with its files and history. */
export class GetDocument {
  readonly #seen: SeenDocuments;

  constructor(seen: SeenDocuments) {
    this.#seen = seen;
  }

  execute(actor: Actor, documentId: string): SeenDocument {
    return this.#seen.answer(actor, this.#seen.find(actor, documentId));
  }
}
