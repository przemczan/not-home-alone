// Puts a built app release on a Google Play track, in one edit: the bundle is uploaded unless Play
// already has its version code (promoting a tested build to another track never uploads it again), with
// --listing the store listing's texts and images are updated, then the track gets the release with the
// changelogs of its version code as notes, then the edit is committed. Any failure discards the edit.
//
//   node tools/mobile-release/src/publish-play.ts --release mobile-v1.2.3 --aab <file>
//     --track internal|alpha|beta|production --mode live|draft [--listing]
//     [--listing-folder <fastlane metadata/android folder>]
//
// The texts, images and changelogs come from --listing-folder, this repository's own by default.
//
// A beta's tag, mobile-beta-v1.2.3-beta.1, goes to the internal track alone, never with the listing
// (docs/installation/decisions/0026-beta-releases.md).
//
// PLAY_SERVICE_ACCOUNT_JSON holds the key of a service account with release rights in Play Console.
// GITHUB_STEP_SUMMARY (set by Actions) gets a line about the result.

import { appendFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { IMAGE_TYPES, openEdit, type PlayEdit } from "./google-play-api.ts";
import { LISTING_FOLDER, readListing, releaseNotesOf } from "./store-listing.ts";
import {
  isMode,
  isTrack,
  MODES,
  requestedRelease,
  TRACKS,
  trackReleasesAfter,
  type Mode,
  type RequestedRelease,
  type Track,
} from "./track-releases.ts";
import { formatVersion, tagOf, versionCodeOf, versionOfBetaTag, versionOfTag } from "./version.ts";

export const PACKAGE_NAME = "com.notnullsoft.nothomealone";

const USAGE =
  "Usage: node tools/mobile-release/src/publish-play.ts --release mobile-v<version> --aab <file> " +
  `--track ${TRACKS.join("|")} --mode ${MODES.join("|")} [--listing] [--listing-folder <folder>]`;

export class PublishUsageError extends Error {
  override readonly name = "PublishUsageError";
}

export class PublishError extends Error {
  override readonly name = "PublishError";
}

export interface PublishArguments {
  readonly releaseTag: string;
  readonly versionName: string;
  readonly versionCode: number;
  readonly aabPath: string;
  readonly track: Track;
  readonly mode: Mode;
  readonly listing: boolean;
  /** Where the listing's texts and images, and the changelogs, are read from. */
  readonly listingFolder: string;
}

export interface PublishedRelease {
  readonly release: RequestedRelease;
  /** False when the changes wait in Play Console for someone to send them for review. */
  readonly sentForReview: boolean;
}

/** Parses the command line, or throws a usage error saying what is wrong. */
export function parsePublishArguments(argv: readonly string[]): PublishArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        release: { type: "string" },
        aab: { type: "string" },
        track: { type: "string" },
        mode: { type: "string" },
        listing: { type: "boolean" },
        "listing-folder": { type: "string", default: LISTING_FOLDER },
      },
      strict: true,
    }));
  } catch (error) {
    throw new PublishUsageError(
      `${error instanceof Error ? error.message : "bad arguments"}\n${USAGE}`,
    );
  }
  const { release, aab, track, mode } = values;
  if (release === undefined || aab === undefined || track === undefined || mode === undefined) {
    throw new PublishUsageError(`--release, --aab, --track and --mode are required\n${USAGE}`);
  }
  const version = versionOfTag(release) ?? versionOfBetaTag(release);
  if (version === null) {
    throw new PublishUsageError(
      `--release "${release}" is not a tag such as ${tagOf({ major: 1, minor: 2, patch: 3 })}`,
    );
  }
  if (!isTrack(track)) {
    throw new PublishUsageError(`--track "${track}" is not one of ${TRACKS.join(", ")}`);
  }
  if (!isMode(mode)) {
    throw new PublishUsageError(`--mode "${mode}" is not one of ${MODES.join(", ")}`);
  }
  if (version.beta !== undefined && (track !== "internal" || values.listing === true)) {
    throw new PublishUsageError(
      `${release} is a beta: it goes to the internal track only, without the store listing`,
    );
  }
  return {
    releaseTag: release,
    versionName: formatVersion(version),
    versionCode: versionCodeOf(version),
    aabPath: aab,
    track,
    mode,
    listing: values.listing === true,
    listingFolder: values["listing-folder"],
  };
}

/** The line a run adds to the job summary. */
export function summaryLine(
  options: { track: string; versionName: string },
  { release, sentForReview }: PublishedRelease,
): string {
  const isDraft = release.status === "draft";
  const summary = (status: string, next = "") =>
    `Play ${options.track}: ${options.versionName} (${status})${next}\n`;
  if (sentForReview) {
    return isDraft ? summary("draft", ". Publish the draft in Play Console") : summary("live");
  }
  return isDraft
    ? summary(
        "draft, not sent for review",
        ". Publish the draft in Play Console, then send the changes for review there, under Publishing overview",
      )
    : summary(
        "not sent for review",
        ". Send the changes for review in Play Console, under Publishing overview",
      );
}

async function ensureBundle(edit: PlayEdit, options: PublishArguments): Promise<void> {
  const { versionCode, aabPath, track, releaseTag } = options;
  if ((await edit.bundleVersionCodes()).includes(versionCode)) {
    console.log(`Version code ${versionCode} is already on Play, assigning it to ${track}`);
    return;
  }
  console.log(`Uploading ${aabPath}`);
  const uploaded = await edit.uploadBundle(aabPath);
  if (uploaded !== versionCode) {
    throw new PublishError(
      `${aabPath} has version code ${uploaded}, ${releaseTag} needs ${versionCode}`,
    );
  }
}

async function updateListing(edit: PlayEdit, root: string): Promise<void> {
  for (const { language, texts, images } of await readListing(root)) {
    console.log(`Updating the ${language} listing`);
    await edit.updateListing(language, texts);
    for (const imageType of IMAGE_TYPES) {
      const files = images[imageType];
      if (files !== undefined) await edit.replaceImages(language, imageType, files);
    }
  }
}

/** Does the whole publish in [edit] and commits it; the caller discards the edit on failure. */
export async function publish(
  edit: PlayEdit,
  options: PublishArguments,
): Promise<PublishedRelease> {
  await ensureBundle(edit, options);
  if (options.listing) await updateListing(edit, options.listingFolder);
  const release = requestedRelease({
    track: options.track,
    mode: options.mode,
    versionCode: options.versionCode,
    versionName: options.versionName,
    releaseNotes: await releaseNotesOf(options.listingFolder, options.versionCode),
  });
  const releases = trackReleasesAfter(await edit.trackReleases(options.track), release);
  await edit.setTrackReleases(options.track, releases);
  const { sentForReview } = await edit.commit();
  console.log(
    `${options.track}: ${releases.map((each) => `${each.name} ${each.status}`).join(", ")}`,
  );
  return { release, sentForReview };
}

async function main(): Promise<number> {
  let options;
  try {
    options = parsePublishArguments(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof PublishUsageError)) throw error;
    console.error(error.message);
    return 2;
  }
  const serviceAccountJson = process.env["PLAY_SERVICE_ACCOUNT_JSON"];
  if (!serviceAccountJson) {
    console.error("PLAY_SERVICE_ACCOUNT_JSON is not set");
    return 2;
  }
  const edit = await openEdit(PACKAGE_NAME, serviceAccountJson);
  try {
    const published = await publish(edit, options);
    const summary = process.env["GITHUB_STEP_SUMMARY"];
    const line = summaryLine(options, published);
    console.log(line.trim());
    if (summary) await appendFile(summary, line);
    return 0;
  } catch (error) {
    await edit.discard().catch(() => undefined);
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main();
