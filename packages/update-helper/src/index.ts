// What the app takes from the helper: the request and status protocol, the shared paths, and the
// verify side of the release signing rule, so a bad download fails before the helper starts, and
// one file read from the verified tarball, such as its migration journal. The release scripts take
// a development build's version and the ffmpeg recipe's hash, so a build and the helper's git mode
// work them out alike. In git mode the app takes the update source config.env names, and reads
// back the git units' records by the same strict rules the helper does.
export * from "./protocol.ts";
export * from "./paths.ts";
export { compareVersions, isPrerelease } from "./release/semver.ts";
export { loadPinnedKeys, type PinnedKey } from "./release/pinned-keys.ts";
export { checkSignedRelease, sha256OfFile, type SignedReleaseFiles } from "./release/check.ts";
export { ReleaseRefusal } from "./release/refusal.ts";
export { readReleaseFile, type ReadReleaseFileOptions } from "./release/archive.ts";
export { readDevVersion } from "./git/version.ts";
export { ffmpegRecipeHash } from "./git/ffmpeg-recipe.ts";
export {
  isAllowedBranch,
  isBranchName,
  MAIN_BRANCH,
  UPDATE_BRANCH_KEY,
  UPDATE_BRANCHES_KEY,
  UPDATE_REPOSITORY_KEY,
  UPDATE_SOURCE_KEY,
  updateSourceOf,
  UpdateSourceError,
  type UpdateSource,
} from "./update-source.ts";
export {
  formatBranchSwitch,
  formatBuilt,
  formatBuildStatus,
  formatHead,
  formatSwitchRequest,
  parseBranchSwitch,
  parseBuilt,
  parseBuildStatus,
  parseHead,
  parseSwitchRequest,
  type BranchSwitch,
  type BuildPhase,
  type BuildStatus,
  type Built,
  type Head,
  type ReturnedToMain,
  type SwitchRequest,
  type SwitchStep,
} from "./git/records.ts";
export { formatSelectedBranch, parseSelectedBranch } from "./git/selected-branch.ts";
