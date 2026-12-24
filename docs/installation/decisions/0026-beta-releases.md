# 0026: Betas of both apps, from main

Release can publish a beta of the server and web app from `main`'s HEAD, and
of the Android app when it has changed, as a GitHub pre-release: an
intermediate release of `main` for anyone willing to test a preview before
the official release. Servers offer betas only when an admin turns on
**Include beta versions** in Settings › Updates; the Android app from GitHub,
only when its member turns it on in App updates.

- **Status:** agreed, 2026-12-20; amended 2026-12-21, betas come from `main`
  behind a toggle, not from any branch, and wait for approval; amended
  2026-12-24, a beta builds the Android app too, reversing "The web app
  only". Amends [0025](0025-one-release-for-both-apps.md), which had no
  prereleases.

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
- **The Android app too, when it changed.** With app commits that call for a
  release since its last one, the app is built and signed as
  `<next version>-beta.<N>`, with its own N, one above the last beta of that
  version. With none, the beta carries its last release's signed files, as a
  release carries an app that isn't bumped. The version codes leave room for
  betas ([mobile 0024](../../mobile-app/decisions/0024-app-releases.md)).
- **The app beta's tag** is `mobile-beta-v<X.Y.Z>-beta.<N>`, on its release
  commit. F-Droid looks for tags that start with `mobile-v`, so it never
  sees one, and neither does the app's next stable version.
- **An app beta never goes down.** When the next app beta would be below one
  already out, as after a `feat` is reverted, the beta run stops: testers'
  phones would refuse the lower version code. A stable release still goes out.
- **Play's internal track only.** Once the pre-release is public, the app's
  bundle goes to internal testing, live, without the store listing. Publish
  to Play refuses a beta on any other track.
- **What it publishes:** the tag `v<X.Y.Z>-beta.<N>` on `main`'s HEAD, the
  app beta's tag when it has one, a GitHub pre-release never marked latest,
  and the image tagged with its exact version alone, which its
  `compose.yaml` pins. No `v<w>`, `mobile-v<m>`,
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
- **Include beta versions** on the server, off by default, kept in
  `release_checks`. On, the check reads GitHub's list of releases instead of
  the latest one and takes the highest version, a beta or not. Off, a beta
  kept from a check made while it was on is not offered, at once.
- **The app's own Include beta versions,** off by default and kept on the
  phone, is a separate switch: the server's is an admin's choice for the
  server ([mobile 0026](../../mobile-app/decisions/0026-in-app-updates-for-the-github-apk.md)).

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
- Without app betas, a large change to the app, such as its redesign, could
  reach a phone only as a stable release.
- Carrying an unchanged app over keeps every release complete with no Play
  work for that beta.
- The tags are pushed before the upload to Play, so a version code Play has
  taken always has a tag and is never handed out again.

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
- **Betas of the web app only** (until 2026-12-24): nothing built a beta for
  Play's testing tracks, so app changes on `main` couldn't be tested.
- **`mobile-v<X.Y.Z>-beta.<N>` for an app beta:** F-Droid's recipe matches it
  and could publish the beta.
- **One beta setting for the server and the app:** an admin would choose for
  every member's phone.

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
