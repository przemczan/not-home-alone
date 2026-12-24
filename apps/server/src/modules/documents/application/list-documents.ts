import { nameMatches, normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import type { DocumentCategory } from "../domain/document.ts";
import { inListOrder } from "../domain/list-order.ts";
import type { MemberLocale } from "../ports/member-locale.ts";
import type { MemberTime } from "../ports/member-time.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocuments, SeenListedDocument } from "./seen-documents.ts";

export interface DocumentsFilter {
  /** What the member typed: every word must match; all documents when left out. */
  readonly query?: string | undefined;
  readonly category?: DocumentCategory | undefined;
}

/** The documents the caller sees, by what expires next (docs/documents/spec.md, Finding a document). */
export class ListDocuments {
  readonly #seen: SeenDocuments;
  readonly #locale: MemberLocale;
  readonly #time: MemberTime;

  constructor(dependencies: {
    readonly seen: SeenDocuments;
    readonly locale: MemberLocale;
    readonly time: MemberTime;
  }) {
    this.#seen = dependencies.seen;
    this.#locale = dependencies.locale;
    this.#time = dependencies.time;
  }

  execute(actor: Actor, { query, category }: DocumentsFilter): readonly SeenListedDocument[] {
    const found = this.#seen
      .list(actor)
      .filter((document) => category === undefined || document.category === category)
      .filter(query === undefined ? () => true : this.#matching(query, actor.memberId));
    const { memberId } = actor;
    return inListOrder(found, this.#time.today(memberId), this.#locale.language(memberId));
  }

  /** Whether each word typed starts a word of the title, the category's name or the note. */
  #matching(query: string, memberId: string): (document: SeenListedDocument) => boolean {
    const words = wordsOf(normalisedName(query));
    const categoryNames = this.#locale.categoryNames(memberId);
    return ({ title, category, note }) => {
      const text = [title, categoryNames[category], note].join(" ");
      return nameMatches(normalisedName(text), words);
    };
  }
}
