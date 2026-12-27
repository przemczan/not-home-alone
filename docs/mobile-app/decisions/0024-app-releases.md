# 0024: App releases on their own tags, one key, reproducible for F-Droid

The Android app is released by hand as `mobile-v<version>`, apart from the
server's `v<version>` releases, at the version semantic-release works out from
the app's commits. One release key signs the app for Google
Play, F-Droid and the APK on GitHub, and F-Droid publishes our signed APK
once its own build of the same commit matches it byte for byte.

- **Status:** accepted, 2026-12-17, by the user. Amended 2026-12-18:
  semantic-release works out the version; the bump still lands by pull
  request. The separate app release, its own workflows, the bump pull
  request, `MOBILE_RELEASE_PR_TOKEN` and the version from semantic-release
  are superseded by
  [installation 0025](../../installation/decisions/0025-one-release-for-both-apps.md),
  2026-12-18: one release carries both apps, and the app's version literals
  land on a release commit off `main`. The key, signing, reproducible builds
  and the version code still stand. Amended 2026-12-24: the version code
  has room for betas.

## Context

The server is released by semantic-release on every push to `main`, tagged
`v<version>` and signed with ed25519
([installation 0013](../../installation/decisions/0013-release-signing.md)).
Servers find updates through GitHub's `releases/latest`. F-Droid reads
`versionCode` and `versionName` as literals and finds app releases by the tag
`mobile-v` ([0011](0011-play-and-fdroid-flavors.md)). F-Droid can publish the
developer's own signed APK when its build from source matches it apart from
the signature ([research](../research/f-droid.md)). `main` is protected, and
changes reach it through pull requests. [0023](0023-sign-in-link-on-the-apps-own-scheme.md)
removed `apps/mobile/app-links/`, so no `assetlinks.json` names the release
key any more.

## Decision

- **Two release streams:** the server's `v<version>` and the app's
  `mobile-v<version>`, with their own versions, workflows and notes. A server
  release carries no APK; `scripts/release/app-release-link.ts` adds a line to
  its notes linking to the newest `mobile-v` release. The app's release is
  made with `--latest=false`, so `releases/latest` stays the newest server
  release.
- **The version:** `versionName` and `versionCode` are literals in
  `apps/mobile/androidApp/build.gradle.kts`, with
  `versionCode = (major × 10000 + minor × 100 + patch) × 100 + slot` (major up
  to 2099, minor and patch 0–99). The slot is N for `-beta.<N>`, 1–98, and 99
  for the stable release, so each beta is above every earlier build and below
  its stable release: 0.11.0-beta.1 is 110001 and 0.11.0 is 110099. Up to
  0.10.0 the code had no slot (0.10.0 is 1000); every new code is above those.
  **This can't be undone once a build is on Play,** which never takes a lower
  code again.
  `pnpm mobile:bump <version>` writes both, refuses a version that isn't
  higher, and drafts both languages' store changelogs from the Conventional
  Commits that touched `apps/mobile`, `packages/contracts` or
  `packages/translations` since the last `mobile-v` tag.
- **The version from semantic-release:** one config,
  `scripts/release/mobile-release-config.ts`, gives semantic-release the tag
  format `mobile-v${version}` and a plugin that hands commit-analyzer only the
  commits that touched those paths, as `changelog.ts` lists them. It leaves
  out the iPhone app's own files, as that app is never released. The version
  is the newer of the last `mobile-v` tag and the version in
  `build.gradle.kts`, raised by what those commits call for (breaking: major,
  `feat`: minor, `fix` and `perf`: patch), so it is never below either, also
  before the first release. semantic-release only works the version out, in
  a dry run: the tag is made by the release workflow, on the commit it
  checked.
- **The bump through a pull request:** `.github/workflows/mobile-prepare-release.yml`,
  run by hand, works the version out, runs `pnpm mobile:bump` and opens the
  bump as a pull request from `mobile-release/<version>`, which lands on
  `main` as an ordinary reviewed pull request. It opens it with the
  `MOBILE_RELEASE_PR_TOKEN` secret when set, so the pull request's checks
  run. The release workflow (`.github/workflows/mobile-release.yml`, run by
  hand) only reads `main`: with the same config, it checks that `main`'s
  version is above the last `mobile-v` tag by at least what the app's
  commits since it call for, and that `main`'s HEAD holds the version and its
  changelogs, and tags that commit. Neither workflow pushes to `main`, and
  neither needs a deploy key or ruleset bypass.
- **API versions:** the release stops when the app speaks an API version the
  OpenAPI file at that commit doesn't offer or marks retired, and its notes
  name the API versions the app speaks.
- **One key everywhere:** the app is enrolled in Play App Signing with "Use my
  own key", exporting our release key with Play's PEPK tool. Play, F-Droid and
  the GitHub APK carry the same certificate, and Play's upload key and its
  app-signing key are the same key.
- **The fingerprint in the repository:** the certificate's SHA-256 is pinned
  in `apps/mobile/signing/release-certificate.txt` and in the F-Droid recipe's
  `AllowedAPKSigningKeys`; a test keeps them equal. The `sign` job refuses an
  APK or bundle signed by any other key, or the placeholder of 64 zeros.
- **Reproducible F-Droid builds with our signature:** the recipe
  (`apps/mobile/fdroid/`) names our APK in `Binaries` and pins our certificate.
  Before signing, the workflow builds the F-Droid APK twice, on two runners
  with no cache and `SOURCE_DATE_EPOCH` from the commit, and stops unless both
  are identical; `apksigcopier compare` checks that F-Droid can copy our
  signature onto its own build.
- **No fallback:** if the builds differ, the release stops, and F-Droid gets
  nothing until it is fixed. We don't switch to F-Droid signing the app with
  its own key, or to our own F-Droid repository, on our own.
- **Signing:** Gradle builds unsigned in CI. The `sign` job, in the
  `release-signing` environment (`main` only, the maintainer's approval),
  signs the APK with `apksigner` and the bundle with `jarsigner`, then writes
  `SHA256SUMS` and signs it with the server releases' ed25519 scheme and keys.
  The keystore is decoded into the runner's temporary folder and deleted when
  the step ends.
- **Play:** the release workflow sends nothing to Play. Publish to Play
  (`.github/workflows/publish-to-play.yml`) puts the signed bundle on a track by
  hand; production only ever gets a draft, published in Play Console.
- **The offline backup:** the keystore and its passwords are kept offline in
  two places the user holds, as the ed25519 backup key is. The user publishes
  under their own Play developer account and F-Droid inclusion request, and
  holds the key.

## Reasons

- The app and the server change at different paces, and a family updates
  them apart: a server fix shouldn't make a store release, and an app release
  shouldn't move what servers install.
- A version from a pull request keeps `main` protected with no bypass, the
  changelogs are reviewed before they reach a store, and a release can't race
  a merge: it builds the commit it checked.
- A version worked out from the commits follows Semantic Versioning without
  anyone choosing it, as the server's does. One config for both workflows
  keeps the version the pull request writes the one the release checks, and
  the release's check stops a feature merged after a smaller bump from
  shipping under a patch version.
- One key lets a member move between Play, F-Droid and the GitHub APK without
  reinstalling, and lets F-Droid publish exactly what we built.
- F-Droid's reproducible builds with the developer's signature are the only
  way to keep one key across stores, and checking reproducibility ourselves
  finds a difference before F-Droid's build server does.
- The ed25519-signed `SHA256SUMS` gives the APK the same check as a server
  release, with keys that are already pinned and backed up.

## Alternatives rejected

- **The APK on every server release:** ties the app's version to the server's
  commits, and a server release would make an app release.
- **The workflow bumping the version and pushing to `main`:** needs a deploy
  key or a ruleset bypass, skips review of the changelogs, and races merges.
  This is also why semantic-release doesn't commit the bump itself.
- **The version passed to Gradle at build time, with no literals:** F-Droid
  reads the literals and the changelog file of each version code from the
  tagged commit.
- **Three digits for the beta's number:** two are enough, and Play's limit of
  2,100,000,000 would leave majors up to 209 only.
- **A version typed in by hand:** nothing checks it matches what the commits
  call for.
- **A versionCode from the run number or the commit count:** F-Droid reads
  literals, and a code worked out from the version needs no state.
- **Play's own app-signing key:** F-Droid and the GitHub APK would then carry
  another certificate, and members couldn't switch store without
  reinstalling.
- **F-Droid signing with its own key, or our own F-Droid repository:** two
  keys again, or a repository to host and keep up; neither is chosen by
  default when a build isn't reproducible.
- **An `assetlinks.json` listing the fingerprint:** no longer needed since
  [0023](0023-sign-in-link-on-the-apps-own-scheme.md).

## Consequences

- Before the first release, the user commits the real certificate SHA-256 to
  `release-certificate.txt` and the recipe through a pull request; until then
  the `sign` job refuses every release.
- Losing the key strands every install outside Play: F-Droid and APK users
  can't update and would have to uninstall and reinstall an app signed with a
  new key. Play can upgrade its app-signing key for Play installs only. Hence
  the offline backup.
- A rotation needs APK Signature Scheme v3's key lineage, Play's key upgrade,
  and changes to `release-certificate.txt`, the recipe in fdroiddata, the
  workflow's one-signer check and the Google Sign-In registration
  ([releasing.md](../releasing.md#key-rotation)).
- Anything that makes the F-Droid build depend on the machine, the time or the
  build cache stops the next release.
- A commit that touches the app counts towards the app's version only with a
  Conventional Commits type, as a server commit does towards the server's.
- Without `MOBILE_RELEASE_PR_TOKEN`, the bump pull request's checks must be
  started by hand: a pull request opened with a workflow's own token starts
  no workflow.
- The runbook is [releasing.md](../releasing.md).
