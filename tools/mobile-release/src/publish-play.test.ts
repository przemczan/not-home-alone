import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayEdit } from "./google-play-api.ts";
import {
  parsePublishArguments,
  publish,
  PublishUsageError,
  summaryLine,
  type PublishArguments,
} from "./publish-play.ts";
import { LISTING_FOLDER } from "./store-listing.ts";
import type { TrackRelease } from "./track-releases.ts";

const base = [
  "--release",
  "mobile-v1.2.3",
  "--aab",
  "app.aab",
  "--track",
  "internal",
  "--mode",
  "live",
];

describe("parsePublishArguments", () => {
  it("parses a release, bundle, track and mode", () => {
    expect(parsePublishArguments(base)).toEqual({
      releaseTag: "mobile-v1.2.3",
      versionName: "1.2.3",
      versionCode: 1020399,
      aabPath: "app.aab",
      track: "internal",
      mode: "live",
      listing: false,
      listingFolder: LISTING_FOLDER,
    });
  });

  it("takes the folder the listing and changelogs are read from", () => {
    const argv = [...base, "--listing-folder", "app-tag/listing"];
    expect(parsePublishArguments(argv).listingFolder).toBe("app-tag/listing");
  });

  it("takes --listing", () => {
    expect(parsePublishArguments([...base, "--listing"]).listing).toBe(true);
  });

  it("takes a beta to the internal track alone, without the listing", () => {
    const beta = ["--release", "mobile-beta-v1.2.3-beta.4", ...base.slice(2)];
    expect(parsePublishArguments(beta)).toMatchObject({
      versionName: "1.2.3-beta.4",
      versionCode: 1020304,
    });
    expect(() => parsePublishArguments([...beta, "--listing"])).toThrow(/internal track only/);
    const open = beta.map((argument) => (argument === "internal" ? "beta" : argument));
    expect(() => parsePublishArguments(open)).toThrow(/internal track only/);
  });

  it.each([
    ["a missing option", base.slice(0, 6)],
    ["a server tag", ["--release", "v1.2.3", ...base.slice(2)]],
    ["an unknown track", [...base.slice(0, 5), "closed", "--mode", "live"]],
    ["an unknown mode", [...base.slice(0, 7), "halt"]],
    ["an unknown option", [...base, "--force"]],
  ])("refuses %s", (_name, argv) => {
    expect(() => parsePublishArguments(argv)).toThrow(PublishUsageError);
  });
});

const published = (status: "draft" | "completed", sentForReview = true) =>
  ({ release: { name: "1.2.3", versionCodes: ["1020399"], status }, sentForReview }) as const;

describe("summaryLine", () => {
  it("asks to publish a draft", () => {
    expect(summaryLine({ track: "production", versionName: "1.2.3" }, published("draft"))).toBe(
      "Play production: 1.2.3 (draft). Publish the draft in Play Console\n",
    );
  });

  it("says a live release is live", () => {
    expect(summaryLine({ track: "internal", versionName: "1.2.3" }, published("completed"))).toBe(
      "Play internal: 1.2.3 (live)\n",
    );
  });

  it("asks to send changes for review that Play didn't, and calls no such release live", () => {
    expect(
      summaryLine({ track: "alpha", versionName: "1.2.3" }, published("completed", false)),
    ).toBe(
      "Play alpha: 1.2.3 (not sent for review). Send the changes for review in Play Console, under Publishing overview\n",
    );
    expect(
      summaryLine({ track: "production", versionName: "1.2.3" }, published("draft", false)),
    ).toBe(
      "Play production: 1.2.3 (draft, not sent for review). Publish the draft in Play Console, then send the changes for review there, under Publishing overview\n",
    );
  });
});

function fakeEdit(bundles: number[], uploaded = 1020399) {
  return {
    bundleVersionCodes: vi.fn<PlayEdit["bundleVersionCodes"]>(async () => bundles),
    uploadBundle: vi.fn<PlayEdit["uploadBundle"]>(async () => uploaded),
    trackReleases: vi.fn<PlayEdit["trackReleases"]>(async (): Promise<TrackRelease[]> => []),
    setTrackReleases: vi.fn<PlayEdit["setTrackReleases"]>(async () => undefined),
    updateListing: vi.fn<PlayEdit["updateListing"]>(async () => undefined),
    replaceImages: vi.fn<PlayEdit["replaceImages"]>(async () => undefined),
    commit: vi.fn<PlayEdit["commit"]>(async () => ({ sentForReview: true })),
    discard: vi.fn<PlayEdit["discard"]>(async () => undefined),
  } satisfies PlayEdit;
}

describe("publish", () => {
  let root: string;
  let options: PublishArguments;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "publish-play-"));
    options = { ...parsePublishArguments(base), listing: true, listingFolder: root };
    await mkdir(join(root, "en-US", "changelogs"), { recursive: true });
    await writeFile(join(root, "en-US", "title.txt"), "Home\n");
    await writeFile(join(root, "en-US", "short_description.txt"), "Short\n");
    await writeFile(join(root, "en-US", "full_description.txt"), "Full\n");
    await writeFile(join(root, "en-US", "changelogs", "1020399.txt"), "Fixes\n");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("uploads the bundle, updates the listing, sets the track with notes and commits", async () => {
    const edit = fakeEdit([]);
    await publish(edit, options);
    expect(edit.uploadBundle).toHaveBeenCalledWith("app.aab");
    expect(edit.updateListing).toHaveBeenCalledWith("en-US", {
      title: "Home",
      shortDescription: "Short",
      fullDescription: "Full",
    });
    expect(edit.setTrackReleases).toHaveBeenCalledWith("internal", [
      {
        name: "1.2.3",
        versionCodes: ["1020399"],
        status: "completed",
        releaseNotes: [{ language: "en-US", text: "Fixes" }],
      },
    ]);
    expect(edit.commit).toHaveBeenCalledOnce();
  });

  it("does not upload a version code Play already has, nor the listing without --listing", async () => {
    const edit = fakeEdit([1020399]);
    await publish(edit, { ...options, listing: false });
    expect(edit.uploadBundle).not.toHaveBeenCalled();
    expect(edit.updateListing).not.toHaveBeenCalled();
    expect(edit.commit).toHaveBeenCalledOnce();
  });

  it("says when Play didn't send the changes for review", async () => {
    const edit = fakeEdit([1020399]);
    edit.commit.mockResolvedValue({ sentForReview: false });
    expect(await publish(edit, options)).toMatchObject({
      release: { status: "completed" },
      sentForReview: false,
    });
  });

  it("refuses a bundle with another version code and commits nothing", async () => {
    const edit = fakeEdit([], 10204);
    await expect(publish(edit, options)).rejects.toThrow(/needs 1020399/);
    expect(edit.commit).not.toHaveBeenCalled();
  });
});
