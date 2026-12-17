// What a Publish to Play run sets on a track: the release it asks for, and which of the track's current
// releases stay beside it. Play's API replaces a track's whole release list, so whatever is left out here
// is gone from the track.

export const TRACKS = ["internal", "alpha", "beta", "production"] as const;
export const MODES = ["live", "draft"] as const;

export type Track = (typeof TRACKS)[number];
export type Mode = (typeof MODES)[number];
export type ReleaseStatus = "completed" | "draft" | "inProgress" | "halted";

export interface ReleaseNote {
  readonly language: string;
  readonly text: string;
}

/** A release of a track, as Play's API has it. */
export interface TrackRelease {
  readonly name?: string;
  readonly versionCodes?: readonly string[];
  readonly status: ReleaseStatus;
  readonly userFraction?: number;
  readonly releaseNotes?: readonly ReleaseNote[];
}

export interface ReleaseRequest {
  readonly track: string;
  readonly mode: string;
  readonly versionCode: number;
  readonly versionName: string;
  readonly releaseNotes: readonly ReleaseNote[];
}

export interface RequestedRelease extends TrackRelease {
  readonly name: string;
  readonly versionCodes: readonly string[];
}

export class TrackReleaseError extends Error {
  override readonly name = "TrackReleaseError";
}

export function isTrack(value: string): value is Track {
  return (TRACKS as readonly string[]).includes(value);
}

export function isMode(value: string): value is Mode {
  return (MODES as readonly string[]).includes(value);
}

/**
 * The release for one run. `live` goes out at once, `draft` waits to be published in Play Console.
 * Production is always a draft: its rollout and the decision to publish belong to Play Console.
 */
export function requestedRelease(request: ReleaseRequest): RequestedRelease {
  const { track, mode, versionCode, versionName, releaseNotes } = request;
  if (!isTrack(track)) {
    throw new TrackReleaseError(`Unknown track "${track}", expected one of ${TRACKS.join(", ")}`);
  }
  if (!isMode(mode)) {
    throw new TrackReleaseError(`Unknown mode "${mode}", expected one of ${MODES.join(", ")}`);
  }
  const status = track === "production" || mode === "draft" ? "draft" : "completed";
  return {
    name: versionName,
    versionCodes: [String(versionCode)],
    status,
    ...(releaseNotes.length > 0 ? { releaseNotes } : {}),
  };
}

const KEPT_BY_DRAFT: readonly ReleaseStatus[] = ["completed", "inProgress", "halted"];

/**
 * The track's releases once [requested] is set. A release of the same version code is replaced. A
 * completed release replaces everything (Play serves it to all the track's users). A draft keeps whatever
 * is live, a rollout included.
 */
export function trackReleasesAfter(
  currentReleases: readonly TrackRelease[],
  requested: RequestedRelease,
): TrackRelease[] {
  const kept = requested.status === "draft" ? KEPT_BY_DRAFT : [];
  const others = currentReleases.filter(
    (current) =>
      kept.includes(current.status) &&
      !requested.versionCodes.some((code) => containsVersionCode(current, code)),
  );
  return [...others, requested];
}

/** The highest version code users get on the track (a completed release or a rollout), or undefined. */
export function liveVersionCode(releases: readonly TrackRelease[]): number | undefined {
  const codes = releases
    .filter((release) => release.status === "completed" || release.status === "inProgress")
    .flatMap((release) => (release.versionCodes ?? []).map(Number));
  return codes.length > 0 ? Math.max(...codes) : undefined;
}

function containsVersionCode(release: TrackRelease, versionCode: string): boolean {
  return (release.versionCodes ?? []).includes(versionCode);
}
