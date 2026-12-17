import { describe, expect, it } from "vitest";
import { linkTitleOf } from "./note-link-title.ts";
import { NOTE_TITLE_MAX_LENGTH } from "./note.ts";

describe("linkTitleOf", () => {
  it("is the note's title when it has one", () => {
    expect(linkTitleOf({ title: "Plans", text: "# Other" })).toBe("Plans");
  });

  it.each([
    ["plain text", "Buy milk", "Buy milk"],
    ["a heading", "## Holiday", "Holiday"],
    ["a quote", "> Wise words", "Wise words"],
    ["a bullet", "- one", "one"],
    ["a star bullet", "* one", "one"],
    ["a plus bullet", "+ one", "one"],
    ["a numbered item", "1. first", "first"],
    ["a numbered item with a bracket", "2) second", "second"],
    ["an open checklist item", "- [ ] pack", "pack"],
    ["a ticked checklist item", "- [x] packed", "packed"],
    ["nested markers", "> - 1. deep", "deep"],
    ["indentation", "   \t  indented", "indented"],
    ["bold text", "**Bold** start", "**Bold** start"],
    ["a hashtag", "#tag", "#tag"],
  ])("is the first line of the text for %s", (_what, text, expected) => {
    expect(linkTitleOf({ title: "", text })).toBe(expected);
  });

  it("skips blank lines and lines that are only markers", () => {
    expect(linkTitleOf({ title: "", text: "\n  \r\n#\n- [ ]\nThe line\nSecond" })).toBe("The line");
  });

  it("is empty for a note with neither a title nor words", () => {
    expect(linkTitleOf({ title: "", text: "" })).toBe("");
    expect(linkTitleOf({ title: "", text: "\n- \n#" })).toBe("");
  });

  it("cuts the line to a title's length, never splitting a character", () => {
    const title = linkTitleOf({
      title: "",
      text: `${"a".repeat(NOTE_TITLE_MAX_LENGTH - 1)}😀 more`,
    });

    expect(title).toBe(`${"a".repeat(NOTE_TITLE_MAX_LENGTH - 1)}😀`);
  });
});
