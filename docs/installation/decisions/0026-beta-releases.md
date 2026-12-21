# 0026: Betas of the server and web app, from main

Release can publish a beta of the server and web app from `main`'s HEAD, as
a GitHub pre-release: an intermediate release of `main` for anyone willing
to test a preview before the official release. Servers offer betas only
when an admin turns on **Include beta versions** in Settings › Updates.

- **Status:** agreed, 2026-12-20; amended 2026-12-21, betas come from `main`
  behind a toggle, not from any branch, and wait for approval. Amends
  [0025](0025-one-release-for-both-apps.md), which had no prereleases.

## Context

[0025](0025-one-release-for-both-apps.md) releases `main` only, as one
GitHub Release that is always the latest. Servers read GitHub's latest
release ([0020](0020-release-check.md)), whose API never answers a
pre-release, and the update helper took only `X.Y.Z`. A change worth trying
on a real server first had no way to reach one short of a release.

The first version of this decision built a beta from any branch. A
branch's database migrations can differ from the ones `main` releases next,
and a server that ran them can't take that release
([the migration guard](../updates-and-backups.md#migration-guard)).

## Decision

- **Release has a `beta` toggle.** Off, it releases `main` as before. On,
  it builds a beta of `main`'s HEAD. The `versions` job plans every run on
  `main`, and `sign` and `publish` check out the commit it planned, so the
  same code is built, signed and tagged.
- **A HEAD already tagged is refused.** When `main`'s HEAD already carries a
  `v*` tag, a beta's or a release's, the plan stops before anything is
  built: there is nothing new to test. A beta when only chores went in since
  the last release is a patch beta.
- **The version** is the web app's next version from `main`'s commits since
  its last release (a patch when none calls for one), with `-beta.<N>`, N
  one above the last beta of that version
  (`scripts/release/app-versions.ts --beta`).
- **The web app only.** The Android app isn't built: the beta carries its
  last release's signed files, as a release carries an app that isn't
  bumped. Betas of the app belong to Play's testing tracks.
- **What it publishes:** the tag `v<X.Y.Z>-beta.<N>` on `main`'s HEAD
  alone, a GitHub pre-release never marked latest, and the image tagged with
  its exact version alone, which its `compose.yaml` pins. No `v<w>`,
  `web-<w>_mobile-<m>`, `latest`, `X` or `X.Y` tag moves, and the next
  release's version leaves beta tags out. A dry run works as for a release.
- **The run says what it releases.** A `workflow_dispatch` form can't show
  computed values, so every run, dry runs too, opens its summary with
  `latest: <tag> (beta|stable), releasing: <tag> (beta|stable)`, from the
  newest published GitHub release (`scripts/release/release-gate.ts`).
- **An approval gate.** A beta, or the first release after a beta, waits in
  the `release-approval` environment for the maintainer before `sign` can
  start, so neither a beta nor the stable release after one is made by
  mistake. Otherwise the gate is skipped and the run signs as before.
- **Versions** are SemVer's: `X.Y.Z` or `X.Y.Z-<pre-release>`, with
  SemVer's precedence (`1.4.0-beta.1` < `1.4.0-beta.2` < `1.4.0`), in the
  update helper, the API contract and the server alike.
- **Include beta versions,** off by default, kept in `release_checks`. On,
  the check reads GitHub's list of releases instead of the latest one and
  takes the highest version, a beta or not. Off, a beta kept from a check
  made while it was on is not offered, at once.

## Reasons

- A beta is a commit of `main`, so its migration history can't diverge from
  the next release's: a server on a beta can always take that release.
- Building, signing and tagging one commit, planned on `main`, keeps the
  signing environment's rule for `main` meaningful.
- Pre-release, never latest, and no moving tags mean a server or a Compose
  pull that doesn't ask for betas never gets one.
- The summary line and the approval gate stand in for the confirmation a
  form can't show: the maintainer sees what is latest and what is made
  before anything is signed.
- Carrying the app over keeps every release complete with no F-Droid or
  Play work for a beta.

## Alternatives rejected

- **A beta from any branch** (this decision's first version): a branch's
  migrations can differ from those `main` releases next, leaving a server
  that ran the beta unable to update; and its image scripts ran with the
  token that pushes images.
- **Running Release from the beta branch:** the workflow file and signing
  scripts would be the branch's, and `release-signing` would have to allow
  every branch.
- **The gate as an expression in `sign`'s `environment:`:** an empty
  environment name, for a run that needs no approval, isn't documented
  behaviour; a job of its own is skipped instead.
- **A moving `beta` image tag:** a tester names the beta they want, and a
  pull never moves under them.
- **Betas of the Android app too:** F-Droid builds from tags and can't take
  a pre-release; Play has its own testing tracks.

## Consequences

- A database that ran a beta can't go back to an older release: its
  migrations are ahead of it.
- Settings never offers or installs a release older than the one running,
  and says why while a beta is newer than the latest release; the
  [migration guard](../updates-and-backups.md#migration-guard) is the
  backstop.
- A server on a beta compares by SemVer, so the beta's final release, or a
  newer beta when included, is offered as an update.
- `sudo nothomealone update` and the installer's default still take the
  latest release; a beta is installed by hand with `--version`.
- The repository needs a `release-approval` environment with the maintainer
  as its required reviewer ([release signing](../release-signing.md#3-make-the-release-approval-environment)).
