import { describe, expect, it } from "vitest";
import { journalTags, unknownMigrationTags } from "./migration-tags.ts";

describe("unknownMigrationTags", () => {
  const journal = ["0000_init", "0059_backups", "0060_location", "0061_places"];

  it("finds nothing when the database's tags are a subset of the journal", () => {
    expect(unknownMigrationTags(["0000_init", "0059_backups"], journal)).toEqual([]);
  });

  it("reports the tags the journal lacks, in the database's order", () => {
    expect(unknownMigrationTags(["0000_init", "0063_b", "0062_a"], journal)).toEqual([
      "0063_b",
      "0062_a",
    ]);
  });

  it("reports a renumbered tag", () => {
    expect(
      unknownMigrationTags(["0000_init", "0061_location"], ["0000_init", "0060_location"]),
    ).toEqual(["0061_location"]);
  });
});

describe("journalTags", () => {
  it("reads the tags in the journal's order", () => {
    const text = JSON.stringify({
      entries: [
        { idx: 1, tag: "0001_b" },
        { idx: 0, tag: "0000_a" },
      ],
    });
    expect(journalTags(text)).toEqual(["0000_a", "0001_b"]);
  });
});
