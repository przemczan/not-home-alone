/**
 * A piece of a comment: plain text, or a mention of a member by id. The design system's own neutral
 * shape (decision 0014): the web app turns it into the stored `<@memberId>` tokens and back.
 */
export type MentionSegment = { kind: "text"; text: string } | { kind: "mention"; memberId: string };

/** A mention in the input's text: the `@Name` characters from `start` up to `end` (exclusive). */
export interface MentionRange {
  readonly start: number;
  readonly end: number;
  readonly memberId: string;
}

/** One change to the text: the characters from `start` up to `end` replaced by `inserted` new ones. */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly inserted: number;
}

/** An `@` being typed: where the `@` is, and the letters after it up to the caret. */
export interface MentionQuery {
  readonly start: number;
  readonly query: string;
}

/**
 * The edit that turns `before` into `after`. With `caret`, the caret's position in `after`, the
 * inserted text is taken to end at the caret, which places an edit inside a run of equal
 * characters ("aa" to "aaa") where the user made it; without it, or when it doesn't fit, the
 * longest common start and end decide.
 */
export function diffEdit(before: string, after: string, caret?: number): TextEdit {
  const delta = after.length - before.length;
  if (caret !== undefined && caret >= 0 && caret <= after.length) {
    const end = caret - delta;
    if (end >= 0 && end <= before.length && before.slice(end) === after.slice(caret)) {
      let start = 0;
      const limit = Math.min(end, caret);
      while (start < limit && before[start] === after[start]) start += 1;
      return { start, end, inserted: caret - start };
    }
  }
  let start = 0;
  const shorter = Math.min(before.length, after.length);
  while (start < shorter && before[start] === after[start]) start += 1;
  let suffix = 0;
  while (
    suffix < shorter - start &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return { start, end: before.length - suffix, inserted: after.length - suffix - start };
}

/**
 * The mentions after an edit: those after it move with the text, those before it stay, and a
 * mention whose characters the edit changes is dropped, its `@Name` left as plain text. Typing
 * right before or right after a mention leaves it whole.
 */
export function applyEdit(ranges: readonly MentionRange[], edit: TextEdit): MentionRange[] {
  const delta = edit.inserted - (edit.end - edit.start);
  return ranges.flatMap((range) => {
    if (range.end <= edit.start) return [range];
    if (range.start >= edit.end) {
      return [{ start: range.start + delta, end: range.end + delta, memberId: range.memberId }];
    }
    return [];
  });
}

/**
 * The `@` being typed at the caret, if any: an `@` at the start or after whitespace, followed by
 * letters only (none yet is fine) up to the caret, and not the start of a mention already made.
 */
export function findMentionQuery(
  text: string,
  caret: number,
  ranges: readonly MentionRange[] = [],
): MentionQuery | null {
  const match = /(?:^|\s)@([\p{L}\p{M}]*)$/u.exec(text.slice(0, caret));
  if (match === null) return null;
  const query = match[1] ?? "";
  const start = caret - query.length - 1;
  if (ranges.some((range) => range.start <= start && start < range.end)) return null;
  return { start, query };
}

/** Lower case, with accents and other marks taken off: "Zoë" and "zoe" match. */
export function foldForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Whether a name matches what was typed after `@`: one of its words starts with it, whatever the case and accents. */
export function matchesMentionQuery(name: string, query: string): boolean {
  const folded = foldForSearch(query);
  return foldForSearch(name)
    .split(/\s+/)
    .some((word) => word.startsWith(folded));
}

/**
 * The text and mentions after choosing a member for the `@` being typed: `@query` becomes
 * `@Name ` (with a space after it), the new mention covers `@Name`, and `caret` is where the caret
 * goes, after the space.
 */
export function insertMention(
  text: string,
  ranges: readonly MentionRange[],
  query: MentionQuery,
  member: { readonly memberId: string; readonly name: string },
): { text: string; ranges: MentionRange[]; caret: number } {
  const end = query.start + 1 + query.query.length;
  const label = `@${member.name}`;
  const inserted = `${label} `;
  const moved = applyEdit(ranges, { start: query.start, end, inserted: inserted.length });
  const mention: MentionRange = {
    start: query.start,
    end: query.start + label.length,
    memberId: member.memberId,
  };
  return {
    text: text.slice(0, query.start) + inserted + text.slice(end),
    ranges: [...moved, mention].toSorted((a, b) => a.start - b.start),
    caret: query.start + inserted.length,
  };
}

/**
 * The text and its mentions as segments, in order: each mention as its member's id, the text
 * between as text segments, none empty. Whitespace around the whole comment is left out.
 */
export function serialiseMentions(text: string, ranges: readonly MentionRange[]): MentionSegment[] {
  const segments: MentionSegment[] = [];
  const pushText = (part: string) => {
    if (part === "") return;
    const last = segments.at(-1);
    if (last?.kind === "text") last.text += part;
    else segments.push({ kind: "text", text: part });
  };
  let position = 0;
  for (const range of ranges.toSorted((a, b) => a.start - b.start)) {
    if (range.start < position || range.end > text.length) continue;
    pushText(text.slice(position, range.start));
    segments.push({ kind: "mention", memberId: range.memberId });
    position = range.end;
  }
  pushText(text.slice(position));

  const first = segments[0];
  if (first?.kind === "text") {
    first.text = first.text.trimStart();
    if (first.text === "") segments.shift();
  }
  const last = segments.at(-1);
  if (last?.kind === "text") {
    last.text = last.text.trimEnd();
    if (last.text === "") segments.pop();
  }
  return segments;
}
