import { describe, expect, it } from "vitest";
import {
  applyEdit,
  diffEdit,
  findMentionQuery,
  foldForSearch,
  insertMention,
  matchesMentionQuery,
  serialiseMentions,
  type MentionRange,
} from "./mention-ranges.ts";

// "Hi @Ann and @Bo" with both names mentioned.
const text = "Hi @Ann and @Bo";
const ann: MentionRange = { start: 3, end: 7, memberId: "m_ann" };
const bo: MentionRange = { start: 12, end: 15, memberId: "m_bo" };

describe("diffEdit", () => {
  it("finds an insertion, a deletion and a replacement", () => {
    expect(diffEdit("ab", "axb")).toEqual({ start: 1, end: 1, inserted: 1 });
    expect(diffEdit("abc", "ac")).toEqual({ start: 1, end: 2, inserted: 0 });
    expect(diffEdit("hello", "hXo")).toEqual({ start: 1, end: 4, inserted: 1 });
  });

  it("places an edit in a run of equal characters at the caret", () => {
    expect(diffEdit("aa", "aaa", 1)).toEqual({ start: 0, end: 0, inserted: 1 });
    expect(diffEdit("aa", "aaa")).toEqual({ start: 2, end: 2, inserted: 1 });
    expect(diffEdit("aaa", "aa", 1)).toEqual({ start: 1, end: 2, inserted: 0 });
  });

  it("falls back to the common start and end when the caret doesn't fit", () => {
    expect(diffEdit("ab", "axb", 0)).toEqual({ start: 1, end: 1, inserted: 1 });
  });
});

describe("applyEdit", () => {
  it("moves the mentions after the edit and keeps those before it", () => {
    // "Hi " becomes "Hello ": 3 characters more before both mentions.
    expect(applyEdit([ann, bo], { start: 1, end: 2, inserted: 4 })).toEqual([
      { start: 6, end: 10, memberId: "m_ann" },
      { start: 15, end: 18, memberId: "m_bo" },
    ]);
    // " and " becomes " or ": Ann stays, Bo moves back by one.
    expect(applyEdit([ann, bo], { start: 8, end: 11, inserted: 2 })).toEqual([
      ann,
      { start: 11, end: 14, memberId: "m_bo" },
    ]);
  });

  it("keeps a mention when typing right before or right after it", () => {
    expect(applyEdit([ann], { start: 3, end: 3, inserted: 1 })).toEqual([
      { start: 4, end: 8, memberId: "m_ann" },
    ]);
    expect(applyEdit([ann], { start: 7, end: 7, inserted: 1 })).toEqual([ann]);
  });

  it("drops a mention whose characters the edit changes", () => {
    // Typing inside "@Ann".
    expect(applyEdit([ann, bo], { start: 5, end: 5, inserted: 1 })).toEqual([
      { start: 13, end: 16, memberId: "m_bo" },
    ]);
    // Deleting its last letter.
    expect(applyEdit([ann, bo], { start: 6, end: 7, inserted: 0 })).toEqual([
      { start: 11, end: 14, memberId: "m_bo" },
    ]);
    // Deleting across both.
    expect(applyEdit([ann, bo], { start: 5, end: 13, inserted: 0 })).toEqual([]);
  });
});

describe("findMentionQuery", () => {
  it("finds an @ at the start or after whitespace, with the letters up to the caret", () => {
    expect(findMentionQuery("@an", 3)).toEqual({ start: 0, query: "an" });
    expect(findMentionQuery("Hi\n@Zoë", 7)).toEqual({ start: 3, query: "Zoë" });
    expect(findMentionQuery("Hi @", 4)).toEqual({ start: 3, query: "" });
    expect(findMentionQuery("Hi @an there", 6)).toEqual({ start: 3, query: "an" });
  });

  it("finds none in an email address, after a non-letter, or away from the caret", () => {
    expect(findMentionQuery("ann@home", 8)).toBeNull();
    expect(findMentionQuery("@an1", 4)).toBeNull();
    expect(findMentionQuery("@an there", 9)).toBeNull();
  });

  it("finds none at a mention already made", () => {
    expect(findMentionQuery(text, 7, [ann, bo])).toBeNull();
    expect(findMentionQuery(text, 7)).toEqual({ start: 3, query: "Ann" });
  });
});

describe("matching names", () => {
  it("folds case and accents", () => {
    expect(foldForSearch("Zoë Łukasz Ćwik")).toBe("zoe łukasz cwik");
    expect(matchesMentionQuery("Zoë", "zoe")).toBe(true);
    expect(matchesMentionQuery("zoe", "ZOË")).toBe(true);
  });

  it("matches the start of any word of the name", () => {
    expect(matchesMentionQuery("Marta Kowalska", "kow")).toBe(true);
    expect(matchesMentionQuery("Marta Kowalska", "mar")).toBe(true);
    expect(matchesMentionQuery("Marta Kowalska", "art")).toBe(false);
    expect(matchesMentionQuery("Marta Kowalska", "")).toBe(true);
  });
});

describe("insertMention", () => {
  it("replaces @query with @Name and a space, records the mention and moves later ones", () => {
    const result = insertMention(
      "Hi @an, see @Bo",
      [{ start: 12, end: 15, memberId: "m_bo" }],
      {
        start: 3,
        query: "an",
      },
      { memberId: "m_ann", name: "Ann Lee" },
    );
    expect(result.text).toBe("Hi @Ann Lee , see @Bo");
    expect(result.ranges).toEqual([
      { start: 3, end: 11, memberId: "m_ann" },
      { start: 18, end: 21, memberId: "m_bo" },
    ]);
    expect(result.caret).toBe(12);
  });
});

describe("serialiseMentions", () => {
  it("gives text and mentions in order, with no empty text", () => {
    expect(serialiseMentions(text, [bo, ann])).toEqual([
      { kind: "text", text: "Hi " },
      { kind: "mention", memberId: "m_ann" },
      { kind: "text", text: " and " },
      { kind: "mention", memberId: "m_bo" },
    ]);
    expect(
      serialiseMentions("@Ann@Bo", [
        { start: 0, end: 4, memberId: "m_ann" },
        { start: 4, end: 7, memberId: "m_bo" },
      ]),
    ).toEqual([
      { kind: "mention", memberId: "m_ann" },
      { kind: "mention", memberId: "m_bo" },
    ]);
  });

  it("keeps line breaks inside and leaves out whitespace around the whole comment", () => {
    expect(serialiseMentions("  one\n\ntwo \n", [])).toEqual([
      { kind: "text", text: "one\n\ntwo" },
    ]);
    expect(serialiseMentions(" @Ann ", [{ start: 1, end: 5, memberId: "m_ann" }])).toEqual([
      { kind: "mention", memberId: "m_ann" },
    ]);
    expect(serialiseMentions(" \n ", [])).toEqual([]);
  });

  it("gives plain text when there are no mentions", () => {
    expect(serialiseMentions(text, [])).toEqual([{ kind: "text", text }]);
  });
});
