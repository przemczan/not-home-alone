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
      versionCode: 10203,
      aabPath: "app.aab",
      track: "internal",
      mode: "live",
      listing: false,
    });
  });

  it("takes --listing", () => {
    expect(parsePublishArguments([...base, "--listing"]).listing).toBe(true);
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

const release = (status: "draft" | "completed") =>
  ({ name: "1.2.3", versionCodes: ["10203"], status }) as const;

describe("summaryLine", () => {
  it("asks to publish a draft", () => {
    expect(summaryLine({ track: "production", versionName: "1.2.3" }, release("draft"))).toBe(
      "Play production: 1.2.3 (draft). Publish the draft in Play Console\n",
    );
  });

  it("says a live release is live", () => {
    expect(summaryLine({ track: "internal", versionName: "1.2.3" }, release("completed"))).toBe(
      "Play internal: 1.2.3 (live)\n",
    );
  });
});

function fakeEdit(bundles: number[], uploaded = 10203) {
  return {
    bundleVersionCodes: vi.fn<PlayEdit["bundleVersionCodes"]>(async () => bundles),
    uploadBundle: vi.fn<PlayEdit["uploadBundle"]>(async () => uploaded),
    trackReleases: vi.fn<PlayEdit["trackReleases"]>(async (): Promise<TrackRelease[]> => []),
    setTrackReleases: vi.fn<PlayEdit["setTrackReleases"]>(async () => undefined),
    updateListing: vi.fn<PlayEdit["updateListing"]>(async () => undefined),
    replaceImages: vi.fn<PlayEdit["replaceImages"]>(async () => undefined),
    commit: vi.fn<PlayEdit["commit"]>(async () => undefined),
    discard: vi.fn<PlayEdit["discard"]>(async () => undefined),
  } satisfies PlayEdit;
}

describe("publish", () => {
  let root: string;
  const options: PublishArguments = {
    ...parsePublishArguments(base),
    listing: true,
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "publish-play-"));
    await mkdir(join(root, "en-US", "changelogs"), { recursive: true });
    await writeFile(join(root, "en-US", "title.txt"), "Home\n");
    await writeFile(join(root, "en-US", "short_description.txt"), "Short\n");
    await writeFile(join(root, "en-US", "full_description.txt"), "Full\n");
    await writeFile(join(root, "en-US", "changelogs", "10203.txt"), "Fixes\n");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it("uploads the bundle, updates the listing, sets the track with notes and commits", async () => {
    const edit = fakeEdit([]);
    await publish(edit, options, root);
    expect(edit.uploadBundle).toHaveBeenCalledWith("app.aab");
    expect(edit.updateListing).toHaveBeenCalledWith("en-US", {
      title: "Home",
      shortDescription: "Short",
      fullDescription: "Full",
    });
    expect(edit.setTrackReleases).toHaveBeenCalledWith("internal", [
      {
        name: "1.2.3",
        versionCodes: ["10203"],
        status: "completed",
        releaseNotes: [{ language: "en-US", text: "Fixes" }],
      },
    ]);
    expect(edit.commit).toHaveBeenCalledOnce();
  });

  it("does not upload a version code Play already has, nor the listing without --listing", async () => {
    const edit = fakeEdit([10203]);
    await publish(edit, { ...options, listing: false }, root);
    expect(edit.uploadBundle).not.toHaveBeenCalled();
    expect(edit.updateListing).not.toHaveBeenCalled();
    expect(edit.commit).toHaveBeenCalledOnce();
  });

  it("refuses a bundle with another version code and commits nothing", async () => {
    const edit = fakeEdit([], 10204);
    await expect(publish(edit, options, root)).rejects.toThrow(/needs 10203/);
    expect(edit.commit).not.toHaveBeenCalled();
  });
});
