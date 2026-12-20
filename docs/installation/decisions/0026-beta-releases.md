# 0026: Betas of the server and web app, from any branch

Release can publish a beta of the server and web app from a branch the
maintainer names, as a GitHub pre-release. Servers offer betas only when an
admin turns on **Include beta versions** in Settings › Updates.

- **Status:** agreed, 2026-12-20. Amends [0025](0025-one-release-for-both-apps.md),
  which had no prereleases.

## Context

[0025](0025-one-release-for-both-apps.md) releases `main` only, as one
GitHub Release that is always the latest. Servers read GitHub's latest
release ([0020](0020-release-check.md)), whose API never answers a
pre-release, and the update helper took only `X.Y.Z`. A change worth trying
on a real server first had no way to reach one short of a release.

## Decision

- **Release takes a `beta_branch` input.** Empty, it releases `main` as
  before. Named, it builds a beta of that branch. The run still starts from
  `main`, so `release-signing` keeps allowing `main` only, and `sign` and
  `publish` check out the run's own `main` commit: the branch's code never
  runs with the signing key or the token that pushes tags and releases.
  `web-image` does run the branch's image scripts with the token that pushes
  images, as it builds the branch's image, so a beta is for a branch the
  maintainer trusts. A branch from before betas, whose plan isn't a beta, is
  refused before anything is built.
- **The version** is the web app's next version from the branch's commits
  since its last release (a patch when none calls for one), with
  `-beta.<N>`, N one above the last beta of that version
  (`scripts/release/app-versions.ts --beta`).
- **The web app only.** The Android app isn't built: the beta carries its
  last release's signed files, as a release carries an app that isn't
  bumped. Betas of the app belong to Play's testing tracks.
- **What it publishes:** the tag `v<X.Y.Z>-beta.<N>` on the branch's HEAD
  alone, a GitHub pre-release never marked latest, and the image tagged with
  its exact version alone, which its `compose.yaml` pins. No `v<w>`,
  `web-<w>_mobile-<m>`, `latest`, `X` or `X.Y` tag moves, and the next
  release's version leaves beta tags out. A dry run works as for a release.
- **Versions** are SemVer's: `X.Y.Z` or `X.Y.Z-<pre-release>`, with
  SemVer's precedence (`1.4.0-beta.1` < `1.4.0-beta.2` < `1.4.0`), in the
  update helper, the API contract and the server alike.
- **Include beta versions,** off by default, kept in `release_checks`. On,
  the check reads GitHub's list of releases instead of the latest one and
  takes the highest version, a beta or not. Off, a beta kept from a check
  made while it was on is not offered, at once.

## Reasons

- Starting from `main` and running only `main`'s scripts where secrets are
  keeps the signing environment's rule meaningful.
- Pre-release, never latest, and no moving tags mean a server or a Compose
  pull that doesn't ask for betas never gets one.
- Carrying the app over keeps every release complete with no F-Droid or
  Play work for a beta.

## Alternatives rejected

- **Running Release from the beta branch:** the workflow file and signing
  scripts would be the branch's, and `release-signing` would have to allow
  every branch.
- **A moving `beta` image tag:** a pull would jump between unrelated
  branches' betas; a tester names the beta they want.
- **Betas of the Android app too:** F-Droid builds from tags and can't take
  a pre-release; Play has its own testing tracks.

## Consequences

- A server on a beta compares by SemVer, so the beta's final release, or a
  newer beta when included, is offered as an update.
- `sudo nothomealone update` and the installer's default still take the
  latest release; a beta is installed by hand with `--version`.
