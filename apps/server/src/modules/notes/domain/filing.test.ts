import { describe, expect, it } from "vitest";
import { archived, filedIn, pinned, unarchived, unfiled, unpinned } from "./filing.ts";

const at = new Date("2026-03-01T09:00:00.000Z");
const later = new Date(at.getTime() + 1000);

describe("a member's filing of a note", () => {
  it("starts in No folder, not pinned, not archived", () => {
    expect(unfiled).toEqual({ folderId: null, pinnedAt: null, archivedAt: null });
  });

  it("moves between folders, keeping its pin", () => {
    const filed = filedIn(pinned(unfiled, at), "folder");
    expect(filed).toEqual({ folderId: "folder", pinnedAt: at, archivedAt: null });
    expect(filedIn(filed, null)).toEqual({ ...filed, folderId: null });
  });

  it("keeps when it was first pinned, and unpins", () => {
    const first = pinned(unfiled, at);
    expect(pinned(first, later).pinnedAt).toEqual(at);
    expect(unpinned(first).pinnedAt).toBeNull();
  });

  it("unpins a note it archives", () => {
    expect(archived(pinned(filedIn(unfiled, "folder"), at), later)).toEqual({
      folderId: "folder",
      pinnedAt: null,
      archivedAt: later,
    });
  });

  it("brings an archived note back when it is pinned or unarchived", () => {
    const inArchive = archived(unfiled, at);
    expect(pinned(inArchive, later)).toEqual({ folderId: null, pinnedAt: later, archivedAt: null });
    expect(unarchived(inArchive)).toEqual(unfiled);
  });
});
