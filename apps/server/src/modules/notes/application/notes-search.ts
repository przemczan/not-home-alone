import type {
  FoundItem,
  ItemsMadeThrough,
  ModuleSearch,
  SearchContext,
} from "../../../platform/modules/index.ts";
import { normalisedName, textMatches, wordsOf } from "../../../platform/search/word-match.ts";
import { linkTitleOf } from "../domain/note-link-title.ts";
import { notePath } from "../domain/note-path.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import { noteWriter } from "./note-writer.ts";

/** How much of the text before a match the piece of it shows. */
const BEFORE_MATCH_LENGTH = 60;

/** Notes in the search across modules: shared ones and the member's own, archived ones too. */
export class NotesSearch implements ModuleSearch {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;
  readonly #madeThrough: Pick<ItemsMadeThrough, "of">;

  constructor(
    notes: NoteRepository,
    checklist: ChecklistRepository,
    madeThrough: Pick<ItemsMadeThrough, "of">,
  ) {
    this.#notes = notes;
    this.#checklist = checklist;
    this.#madeThrough = madeThrough;
  }

  find({ familyId, member, query, limit }: SearchContext): readonly FoundItem[] {
    const words = wordsOf(normalisedName(query));
    const found = this.#notes.holding(familyId, member.memberId, words, limit);
    const madeThrough = this.#madeThrough.of(found.map(({ id }) => id));
    return found.map((note) => {
      const items = this.#checklist.listOf(familyId, note.id);
      const lines = [note.text, ...items.map((item) => item.text)].filter((line) => line !== "");
      return {
        kind: "note",
        itemId: note.id,
        title: linkTitleOf(note),
        path: notePath(note.id),
        text: pieceAround(lines.join("\n"), words),
        writer: noteWriter(note, items, member.memberId, madeThrough.get(note.id)),
      };
    });
  }
}

/** The text from a little before its first matching word, or from its start; the platform cuts it. */
function pieceAround(text: string, words: readonly string[]): string {
  // Once over the whole text, as a long note that matches by its title alone has no word to find.
  if (!words.some((word) => textMatches(text, [word]))) return text.trim();
  const tokens = text.split(/(?<=\s)/u);
  let from = Math.max(
    0,
    tokens.findIndex((token) => words.some((word) => textMatches(token, [word]))),
  );
  let before = 0;
  while (from > 0 && before + (tokens[from - 1]?.length ?? 0) <= BEFORE_MATCH_LENGTH) {
    from -= 1;
    before += tokens[from]?.length ?? 0;
  }
  return `${from > 0 ? "…" : ""}${tokens.slice(from).join("").trim()}`;
}
