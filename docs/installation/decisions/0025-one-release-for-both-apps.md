# 0025: One release for both apps, each with its own version

The server and web app and the Android app are released together, by hand,
as one GitHub Release tagged `web-<w>_mobile-<m>`. Each app keeps its own
version, worked out from its own tags and the commits that touched its own
folders, and the release always carries both apps' signed files.

- **Status:** agreed, 2026-12-18. Supersedes the separate app release and
  the bump pull request of [mobile 0024](../../mobile-app/decisions/0024-app-releases.md). Amended by
  [0026](0026-beta-releases.md): betas of both apps, and a new version code.

## Context

Until now there were four workflows. Release ran semantic-release on every
push to `main` and to `rc`, once the `STABLE_RELEASES_ENABLED` variable was
`true`, and tagged the server `v<version>`
([0013](0013-release-signing.md)). The app had its own three: Prepare mobile
release opened a bump pull request, with the `MOBILE_RELEASE_PR_TOKEN`
secret so its checks ran; Mobile release tagged `mobile-v<version>` on
`main`; Mobile publish to Play moved a release between Play tracks
([mobile 0024](../../mobile-app/decisions/0024-app-releases.md)). That meant
two releases, two `SHA256SUMS`, two approvals and a pull request to merge for
each app release. GitHub's latest release, which servers read, could only
ever be the server's.

F-Droid reads `versionName` and `versionCode` as literals and the store
changelogs from the tagged commit
([mobile 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)),
and `main` is protected: no workflow pushes to it.

## Decision

- **Two manual workflows:** **Release** (`.github/workflows/release.yml`)
  and **Publish to Play** (`.github/workflows/publish-to-play.yml`), both
  started from **Actions › Run workflow**. Nothing releases on a push.
- **Release runs from `main` only;** a dry run can start from any branch but
  still builds `main`. **Dry run** is ticked by default. There are no
  prereleases, no `rc` branch and no `STABLE_RELEASES_ENABLED`.
- **Each app has its own version,** read by `scripts/release/app-versions.ts`
  from the app's own tags and the Conventional Commits since its last
  release that touched its folders. `@semantic-release/commit-analyzer`,
  with the `conventionalcommits` preset, reads the commits: a breaking change
  makes a major release, a `feat` a minor one, a `fix` or `perf` a patch.
  semantic-release itself is no longer run.
- **The folders:** the mobile app is `apps/mobile`, `packages/contracts` and
  `packages/translations`. The web app is everything but `apps/mobile`,
  `tools/mobile-release` and `docs`, so a change to the contracts or the
  translations releases both apps.
- **Only an app with releasable commits is bumped.** With neither, the run
  ends with a notice and releases nothing. Before its first tag, the web app
  starts at `1.0.0`, and the mobile app at the literals in
  `build.gradle.kts`, raised by what its commits call for.
- **The tags:** `v<w>` on `main`'s HEAD for a bumped web app.
  `mobile-v<m>` on a release commit: a child of `main`'s HEAD that holds the
  bumped `versionName` and `versionCode` literals and both fastlane
  changelogs, which F-Droid builds from. The release commit is pushed only as
  tags, never to `main`. The release's own tag, `web-<w>_mobile-<m>`, is on
  the release commit when the app is bumped, else on `main`'s HEAD.
- **Tags are read directly,** with `git tag --list`, not with
  semantic-release's `git tag --merged`: the `mobile-v` tags sit on commits
  that `main` never holds, so `--merged` wouldn't find them. The commits
  since a tag are those since where it meets `main`.
- **One GitHub Release** per run, tagged `web-<w>_mobile-<m>`, with both
  versions in its title (`NotHomeAlone <w> · app <m>`) and its notes, and
  always marked GitHub's latest.
- **It always carries both apps' files.** A bumped app's are built in the
  run. An app that isn't bumped has its files carried over from the release
  that holds its version (`scripts/release/release-files.ts`), after that
  release is verified against its own signed `SHA256SUMS`. Before the first
  combined release, that is the app's own `v` or `mobile-v` release.
- **One `SHA256SUMS`** lists every file of both apps, and is signed once, in
  the `release-signing` environment, after the maintainer's approval.
- **Draft first:** the `publish` job pushes the tags, attaches the files to a
  draft, tags a new image from the signed digest, and only then makes the
  release public and latest.
- **The store changelogs:** Release takes `mobile_changelog_en` and
  `mobile_changelog_pl`, Play's "What's new" text, with `\n` for a new line
  and at most 500 characters each. Left empty, each is drafted from the
  app's commits; the Polish draft keeps the commits' English under Polish
  headings.
- **The version code** stayed `major × 10000 + minor × 100 + patch`. Changed
  2026-12-24, to make room for betas: that × 100, plus the beta's number or
  99 for a stable release. It can't be undone once a build is on Play
  ([mobile 0024](../../mobile-app/decisions/0024-app-releases.md)).
- **Play:** a bumped app's bundle goes to the internal track, live, with the
  store listing. Publish to Play moves a release to another track by hand,
  and production only ever gets a draft.
- **Servers** read both `v<w>` and `web-<w>_mobile-<m>` tags, take the
  server's version from the first part, and download a release's files by
  its own tag. A release that only bumps the app keeps the server's version,
  so it is never offered as an update.

## Reasons

- One run, one approval and one signature for a release of either app or
  both, with no pull request to merge first.
- Per-app versions keep the ADR 0024 reason: a server fix doesn't make a
  store release, and an app release doesn't move what servers install.
- Carrying the other app's files over means each release is complete: the
  latest release always has the newest server and the newest app.
- A release commit off `main` gives F-Droid the literals and changelogs it
  reads at the tag, while `main` stays protected with no bypass.
- Changelogs given as inputs are written once, at release time, instead of
  in a pull request that had to be merged before the release could start.

## Alternatives rejected

- **The four workflows as they were:** two releases and two approvals for
  one change to the shared contracts, and a bump pull request each time.
- **One version for both apps:** every server fix would make a store
  release, and every app fix a server update.
- **Pushing the release commit to `main`:** needs a ruleset bypass or a
  token that can push past protection.
- **semantic-release for each app:** it finds the last release with
  `git tag --merged`, which can't see a tag off `main`.

## Consequences

- `main`'s `versionName` and `versionCode` literals and fastlane changelogs
  no longer match the released app: they hold the last version written by
  hand. Local and debug builds show that old `versionName`.
- Servers on a release from before this change read only `v<version>` tags,
  so they can't see a combined release: their release check fails on its
  tag, and updates from Settings stop. Each needs one update by hand
  ([release signing](../release-signing.md#servers-from-before-the-combined-releases)).
  The first combined release says so in its notes.
- F-Droid's recipe names our APK as
  `releases/download/mobile-v%v/nothomealone-%v.apk` in `Binaries`, a
  release that no longer exists. The recipe is left as it is, and F-Droid
  releases are out of scope for now, until the user decides whether F-Droid
  signs the app with its own key, which would drop `Binaries`.
- A release that bumps only one app still makes a new GitHub Release, with
  the other app's files unchanged.
- The runbooks are [release signing](../release-signing.md) and the app's
  [releasing.md](../../mobile-app/releasing.md).
