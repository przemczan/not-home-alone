import {
  POLL_OPTION_MAX_LENGTH as CONTRACT_POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX as CONTRACT_POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN as CONTRACT_POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX_LENGTH as CONTRACT_POLL_QUESTION_MAX_LENGTH,
} from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { InvalidPoll, InvalidVote } from "./errors.ts";
import { pollContent } from "./message-content.ts";
import {
  chosenOptionIds,
  newPoll,
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX_LENGTH,
  pollQuestion,
  type PollKind,
} from "./poll.ts";

function refusal(work: () => unknown): string | undefined {
  try {
    work();
  } catch (error) {
    if (error instanceof InvalidPoll || error instanceof InvalidVote) return error.reason;
    throw error;
  }
  return undefined;
}

function optionsOf(kind: PollKind, options: readonly string[]): readonly string[] {
  return newPoll({ kind, several: false, options }).options;
}

describe("a new poll", () => {
  it("has the limits of the contracts the web checks against", () => {
    expect([
      POLL_QUESTION_MAX_LENGTH,
      POLL_OPTIONS_MIN,
      POLL_OPTIONS_MAX,
      POLL_OPTION_MAX_LENGTH,
    ]).toEqual([
      CONTRACT_POLL_QUESTION_MAX_LENGTH,
      CONTRACT_POLL_OPTIONS_MIN,
      CONTRACT_POLL_OPTIONS_MAX,
      CONTRACT_POLL_OPTION_MAX_LENGTH,
    ]);
  });

  it("has a question of 1 to 120 characters once trimmed, mentioning nobody", () => {
    const longest = "a".repeat(POLL_QUESTION_MAX_LENGTH);
    expect(pollQuestion(` ${longest} `, [])).toBe(longest);
    for (const [text, mentionedIds] of [
      ["  ", []],
      [`${longest}a`, []],
      ["When, Ben?", ["ben"]],
    ] as const) {
      expect(refusal(() => pollQuestion(text, mentionedIds))).toBe("poll-question");
    }
  });

  it("keeps text options in the order given, trimmed, and days in time order", () => {
    expect(optionsOf("text", [" Pizza ", "Fish"])).toEqual(["Pizza", "Fish"]);
    expect(optionsOf("days", ["2026-10-02", "2026-09-30"])).toEqual(["2026-09-30", "2026-10-02"]);
    expect(optionsOf("days-with-times", ["2026-10-02T18:00", "2026-10-02T09:30"])).toEqual([
      "2026-10-02T09:30",
      "2026-10-02T18:00",
    ]);
  });

  it.each<[string, PollKind, readonly string[]]>([
    ["poll-options", "text", ["One"]],
    ["poll-options", "text", Array.from({ length: 11 }, (_, index) => `Option ${String(index)}`)],
    ["poll-option", "text", ["One", " "]],
    ["poll-option", "text", ["One", "a".repeat(81)]],
    ["poll-option-twice", "text", ["Pizza", " pizza "]],
    ["poll-option", "days", ["2026-02-28", "2026-02-30"]],
    ["poll-option", "days", ["2026-02-28", "2026-02-28T10:00"]],
    ["poll-option", "days-with-times", ["2026-02-28T10:00", "2026-02-28"]],
    ["poll-option", "days-with-times", ["2026-02-28T10:00", "2026-02-28T24:30"]],
    ["poll-option-twice", "days", ["2026-02-28", "2026-02-28"]],
  ])("is refused as %s: %s %j", (reason, kind, options) => {
    expect(refusal(() => optionsOf(kind, options))).toBe(reason);
  });

  it("has no files and no link, and isn't a reply", () => {
    const alone = {
      question: "Which?",
      mentionedIds: [],
      poll: { kind: "text", several: false, options: ["A", "B"] },
      fileIds: [],
      link: null,
      replyToId: undefined,
    } as const;
    expect(pollContent(alone)).toMatchObject({ text: "Which?", poll: { options: ["A", "B"] } });
    for (const beside of [
      { fileIds: ["file"] },
      { link: { module: "notes", itemId: "note" } },
      { replyToId: "message" },
    ]) {
      expect(refusal(() => pollContent({ ...alone, ...beside }))).toBe("poll-alone");
    }
  });
});

describe("a vote", () => {
  const options = ["a", "b"].map((id) => ({ id, value: id, memberIds: [] }));

  it("chooses the poll's own options, each counted once, or none", () => {
    expect(chosenOptionIds({ several: true, options }, ["b", "a", "b"])).toEqual(["b", "a"]);
    expect(chosenOptionIds({ several: false, options }, ["a", "a"])).toEqual(["a"]);
    expect(chosenOptionIds({ several: false, options }, [])).toEqual([]);
  });

  it("chooses at most one in a poll of one choice, and never another poll's", () => {
    expect(refusal(() => chosenOptionIds({ several: false, options }, ["a", "b"]))).toBe(
      "poll-one-choice",
    );
    expect(refusal(() => chosenOptionIds({ several: true, options }, ["a", "c"]))).toBe(
      "poll-option-unknown",
    );
  });
});
