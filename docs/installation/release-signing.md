# Release signing: the maintainer's guide

How the maintainer makes the release signing keys, sets up GitHub, cuts a
release and handles a lost or rotated key. The scheme is
[0013](decisions/0013-release-signing.md); this page is the set-up only the
maintainer can do.

## What a release holds

One release carries both apps: the server and web app, at version `<w>`, and
the Android app, at version `<m>`
([0025](decisions/0025-one-release-for-both-apps.md)). Each app's version
comes from its own commits (see "Cutting a release"), always `X.Y.Z`. The
root `package.json` keeps `0.0.0`; nothing reads a release's version from it.

Each GitHub Release is tagged `web-<w>_mobile-<m>`, such as
`web-1.2.3_mobile-0.4.0`, is titled `NotHomeAlone <w> · app <m>`, and
carries:

- `nothomealone-<w>-linux-x64.tar.gz` and `nothomealone-<w>-linux-arm64.tar.gz`
- `openapi-v<n>.json`, the committed OpenAPI file of each API version that
  isn't retired ([architecture 0015](../architecture/decisions/0015-openapi-file-published.md))
- `install.sh`, the one-line installer, with the repository and the pinned keys
  written into it ([install script](install-script.md))
- `compose.yaml`, the Compose file for the container install, with
  `image: ghcr.io/<owner>/nothomealone:<tag>`. The tag is the major, `X`, or
  `0.Y` while the major is 0
- `image-digest.txt`, one line: `ghcr.io/<owner>/nothomealone@sha256:<index digest>`
- the source tarballs of the bundled ffmpeg and zlib
  ([0023](decisions/0023-bundled-ffmpeg.md))
- `nothomealone-<m>.apk` and `nothomealone-<m>.aab`, the signed Android app
  ([releasing the Android app](../mobile-app/releasing.md))
- `SHA256SUMS`, in `sha256sum`'s format, listing every other file of both apps
- `SHA256SUMS.sig`, 1 to 4 lines of `ed25519 <key id> <base64 signature>`,
  each a signature over the exact bytes of `SHA256SUMS`

Every release carries both apps' files. When only one app has a new version,
the other's files are carried over from the release that holds its version,
once that release's own `SHA256SUMS` and signature check out. Its notes say
which release that is.

The image has the tags `X.Y.Z`, `X.Y`, `X` and `latest`, made only when the
server is bumped. The `publish` job makes them from the signed digest alone,
and the Release stays a draft unless every tag resolves to that digest.

A server trusts the public keys in `deploy/keys/release-signing/`, which every
tarball carries as `release-signing-keys/`. A release passes only when at least
one pinned key's signature verifies and none fails; lines by keys it doesn't
pin are skipped.

`install.sh` is trusted the same way when a server fetches it:
`sudo nothomealone update` runs a release's `install.sh` only once the
installed release's helper has checked that `SHA256SUMS`, signed by a key it
pins, lists it with its hash
([updating from the server's shell](updates-and-backups.md#updating-from-the-servers-shell)).
So `SHA256SUMS` must keep listing `install.sh`, and a server whose pinned keys
no longer sign releases is updated with the one-line installer of a newer
release instead.

## The two keys

- **Active key:** signs every release. Its private key lives only in the
  `release-signing` GitHub environment.
- **Backup key:** signs nothing in normal times. Its private key never goes
  on GitHub. Keep it offline: one copy in a password manager and one on
  removable media kept somewhere safe.

The release workflow refuses to publish unless exactly one active key and at
least one backup key are pinned.

## One-time set-up

### 1. Make both keys

On a machine you trust, in a checkout of the repository, run:

```sh
umask 077
mkdir -p ~/nothomealone-keys
pnpm release:keygen --role active --private-out ~/nothomealone-keys/active.pem
pnpm release:keygen --role backup --private-out ~/nothomealone-keys/backup.pem
```

Each command prints the key's id. The private key goes to the file you name,
readable by you alone; the command refuses a path inside the repository or a
file that already exists. The public key and its entry in `keys.json` go to
`deploy/keys/release-signing/`.

Get the changed `deploy/keys/release-signing/` folder (the two `.pem` files
and `keys.json`) onto `main`. It holds public keys only.

Store `backup.pem` in your password manager and on removable media, then
delete it from the machine.

### 2. Make the `release-signing` environment

In the repository on GitHub, open **Settings › Environments › New
environment** and name it `release-signing`. Then:

1. **Required reviewers:** add yourself, so every signing run waits for your
   approval. Leave "Prevent self-review" off if you are the only maintainer.
2. **Deployment branches and tags:** choose "Selected branches and tags" and
   add the branch `main` only.
3. **Environment secrets:** add `RELEASE_SIGNING_KEY` and paste the whole of
   `active.pem`, from `-----BEGIN PRIVATE KEY-----` to
   `-----END PRIVATE KEY-----`.

Then delete `active.pem` from your machine. GitHub keeps the only copy; if it
is ever lost, the backup key takes over (see below).

### 3. Make the `release-approval` environment

A beta, or the first release after a beta, waits here for your approval
before signing starts ([0026](decisions/0026-beta-releases.md)), so neither
is started by mistake. In **Settings › Environments › New environment**,
name it `release-approval`. Then:

1. **Required reviewers:** add yourself, the maintainer. Leave "Prevent
   self-review" off, as you start the runs you approve.
2. **Deployment branches and tags:** choose "Selected branches and tags" and
   add the branch `main` only.
3. **Environment secrets:** none. The approval is the environment's only
   job; the keys stay in `release-signing`.

### 4. Set the repository's permissions

- **Settings › Actions › General › Workflow permissions:** choose "Read
  repository contents and packages permissions". The Release workflow asks
  for `contents: write` in one job alone, `publish`, which pushes the tags,
  attaches the files and makes the release public.
- **Settings › Rules › Rulesets:** protect `main`. Block force pushes and
  deletion, and let only maintainers push. Don't require a pull request:
  changes are merged straight into `main`. Release never pushes to `main`;
  it pushes tags only.

### 5. Set up the image's package

After the first release has pushed the image, open the package `nothomealone`
on GitHub (your profile or organisation, **Packages**):

1. **Package settings › Change visibility:** make it public, so admins can
   pull without signing in.
2. Check it is linked to the repository. The image's
   `org.opencontainers.image.source` label does this; if the package shows no
   repository, use **Connect repository**.
3. **Package settings › Manage Actions access:** if the package was created
   some other way, give this repository's Actions write access.

## Cutting a release

Releases are cut by hand, with the **Release** workflow
(`.github/workflows/release.yml`); a push releases nothing. Write each commit
to `main` as a [Conventional Commit](https://www.conventionalcommits.org/):
since an app's last release, a `fix:` or `perf:` calls for a patch, a `feat:`
for a minor version, and a `!` after the type or a `BREAKING CHANGE:` footer
for a major one. Other types, such as `docs:` or `chore:`, release nothing.

Each app counts only the commits that touched its own folders
([0025](decisions/0025-one-release-for-both-apps.md)):

- **The Android app:** `apps/mobile`, `packages/contracts` and
  `packages/translations`.
- **The server and web app:** everything but `apps/mobile`,
  `tools/mobile-release` and `docs`.

A change to the contracts or the translations counts for both. Only an app
whose commits call for a release gets a new version; the other keeps its
own.

To release, open **Actions › Release › Run workflow** on `main`, untick **Dry
run** (it is ticked by default). The two changelog fields are the Android
app's store changelogs; left empty, they are drafted from its commits
([releasing the Android app](../mobile-app/releasing.md#each-release)). A
release started from any other branch stops at once. The jobs:

1. **Work out the versions** (`versions`) reads each app's last tag, `v<w>`
   or `mobile-v<m>`, and the commits since. The run's summary opens with
   the newest published release and the one being made, such as
   `latest: web-1.4.0_mobile-0.3.0 (stable), releasing: web-1.5.0_mobile-0.3.0 (stable)`,
   dry runs too. With nothing to release, the run ends with a notice.
   Otherwise it prints both versions, the release's title and its notes in
   the summary. For a bumped Android app, it also makes the release commit
   (see below).
2. **For a bumped server:** `web-build` lints, type checks, tests, builds both
   tarballs, and adds the OpenAPI files and `install.sh`. `web-image` builds
   the image from those tarballs, runs the Compose smoke test, pushes it by
   digest alone (no tags), and writes `image-digest.txt` and `compose.yaml`.
   They hold no secret.
3. **For a bumped Android app:** `mobile-check`, `mobile-build`,
   `mobile-rebuild` and `mobile-compare` check the app and build it twice,
   unsigned ([releasing the Android app](../mobile-app/releasing.md#each-release)).
4. **For an app that isn't bumped:** `carry-over` downloads the release that
   holds its version, verifies it against its signed `SHA256SUMS` and keeps
   that app's files.
5. **After a beta** (the summary's `latest` is a beta), `approve` waits for
   you first, alongside the builds: check the summary line, then **Review
   deployments › release-approval › Approve**. Rejecting it stops the run
   before signing. After a stable release, `approve` is skipped.
6. The `sign` job waits for you. Open the run, check both versions and the
   notes in the summary, then **Review deployments › release-signing ›
   Approve**. The job signs a bumped app's APK and bundle, writes one
   `SHA256SUMS` for every file of both apps, signs it and verifies the
   signature.
7. The `publish` job verifies again and pushes the tags: `v<w>` on `main`'s
   HEAD for a bumped server, `mobile-v<m>` on the release commit for a bumped
   app, and the release's own `web-<w>_mobile-<m>`. It attaches every file to
   a draft, makes the image tags from the signed digest for a bumped server,
   and then makes the release public and GitHub's latest.

   Release sends a stable release nowhere else: run Publish to Play by hand
   ([releasing the Android app](../mobile-app/releasing.md#5-release-you)).
8. **For a beta of the Android app:** `play-beta` sends its bundle to Play's
   internal track.

The release commit is a child of `main`'s HEAD with the app's new
`versionName` and `versionCode` and its store changelogs. It is pushed only
as tags, never to `main`, so `main`'s literals and changelogs stay behind the
released app.

The notes come from the commits. When they need more, such as naming an API
version the release retires
([architecture 0013](../architecture/decisions/0013-api-version-lifetime.md)),
edit them on the Releases page once the release is public.

### Versions

Each app's release is `X.Y.Z`. A bumped server's image gets the tags
`X.Y.Z`, `X.Y`, `X` and `latest`; a release that bumps only the app makes no
image tags, and the server's stay as they were. Each app's beta is
`X.Y.Z-beta.N`, with its own N (see [A beta](#a-beta)).

A server reads the server's version from the release's tag, the `<w>` of
`web-<w>_mobile-<m>`. A release that bumps only the app keeps that version,
so no server is offered it as an update.

To install a given server version, name it; the installer finds the newest
release that carries it:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh \
  | sudo bash -s -- --version 1.2.3
```

### The first release

With no `v` tag yet, the server's first version is `1.0.0`. With no
`mobile-v` tag yet, the app's first version is the one in
`apps/mobile/androidApp/build.gradle.kts`, raised by what its commits call
for. An app whose commits call for nothing and that was never released stops
the run.

An app released before the two were combined keeps its version: its last
`v<w>` or `mobile-v<m>` tag counts, and its files are carried over from that
release.

### Servers from before the combined releases

A server on a release from before the combined releases reads only
`v<version>` tags. It can't read a `web-<w>_mobile-<m>` tag, so its release
check fails and Settings offers no update. Update each such server once by
hand, with the one-line installer of the new release:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh | sudo bash
```

It installs the latest release, keeping the config, the key and the data,
as an update does. To install a given version, add `-s -- --version X.Y.Z`
as above. After that, Settings and `sudo nothomealone update` find later
releases by themselves. The first combined release says this in its notes.

A container install updates as before, with `docker compose pull` and
`docker compose up -d`: the image tags don't change.

### A beta

A beta is a preview of the server and web app from `main`'s HEAD, and of
the Android app when it has changed since its last release, for anyone
willing to test it before the next release
([0026](decisions/0026-beta-releases.md)). Open **Actions › Release › Run
workflow** on `main`, as for a release, tick **Beta**, and untick **Dry
run**. The changelog fields are the Android app's, as for a release.

- **Its version** is the one the server's next release would have, worked
  out from `main`'s commits since the server's last release as above (a
  patch when none calls for one, such as only chores), with `-beta.<N>`
  after it: `1.4.0-beta.1`, then `1.4.0-beta.2` for the next beta of
  `1.4.0`.
- **The Android app's version** is worked out the same way from its own
  commits: `0.11.0-beta.1`. With no commit that calls for a release, the beta
  carries its last release unchanged. A beta below one already out stops the
  run ([the app's betas](../mobile-app/releasing.md#a-beta)).
- **Nothing new, no beta:** when `main`'s HEAD already carries a `v` tag, a
  beta's or a release's, the run stops before anything is built ("main's
  HEAD is already v1.4.0-beta.1: nothing new to test"). Merge something
  first.
- **The jobs** are a release's: `web-build` and `web-image` build and check
  `main`'s HEAD, the `mobile-` jobs build the Android app's beta or
  `carry-over` carries its last release, `approve` waits for your approval in
  `release-approval`, `sign` waits for it in `release-signing`, `publish`
  publishes it, and `play-beta` sends the app's beta to Play's internal
  track. Every job works on the commit `versions` planned.
- **What it publishes:** the tag `v<version>-beta.<N>` on `main`'s HEAD;
  `mobile-beta-v<version>-beta.<N>` on the release commit for an app beta; a
  GitHub **pre-release**, never the latest release; and the image
  tagged with its exact version alone. No `v<w>`, `web-<w>_mobile-<m>`,
  `latest`, `X` or `X.Y` tag moves, and the next release's version doesn't
  count betas, so `main` releases as if there were none.
- **The release after it** waits in `release-approval` too, so the stable
  release that follows a beta is never started by mistake.
- **No way back:** a server that ran a beta has its migrations; it can take
  the next release, but not go back to an older one.
- **Who gets it:** a server offers a beta only with **Settings › Updates ›
  Include beta versions** on ([updates](updates-and-backups.md#the-release-check)).
  To install one by hand, name its version:

  ```sh
  curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh \
    | sudo bash -s -- --version 1.4.0-beta.1
  ```

  With Compose, set the image tag to the beta's version, such as
  `ghcr.io/owner/nothomealone:1.4.0-beta.1`; a pull never moves it, so go
  back to a release's track by hand.

A dry run of a beta, with **Dry run** ticked, works out its version, writes
its notes and builds and checks `main`, and publishes nothing.

### A dry run

Open **Actions › Release › Run workflow** and leave **Dry run** ticked. A dry
run can start from any branch, but it always works on `main`. It works out
both versions, makes the release commit, writes the notes, runs every check
and build of a bumped app, and carries over the other app's files. It skips
the image's smoke test and push, and stops before signing. Nothing is tagged,
pushed or published, and nothing waits for your approval.

### When a job fails

Nothing is tagged before `publish`, and nothing is public before its last
step.

- **A job before `sign` fails** (a check, a build, the smoke test, the push
  or a carry-over): nothing was signed or published. A digest that was
  already pushed stays untagged and harmless. Fix the cause and run Release
  again; it works out the versions again, the fix's commit included.
- **You reject the signing:** the digest `web-image` pushed stays in the
  package, untagged. Delete it from the package's page, under its versions
  (**Package settings**, or the package's version list).
- **`publish` fails,** such as when a tag doesn't resolve to the signed
  digest: the release stays a draft, and some tags may be pushed already. Use
  **Re-run failed jobs** on that run, within 7 days, while its artifacts are
  kept. The re-run accepts the tags it already pushed, attaches the files
  again and moves the image tags again. Don't start a new run instead: it
  would find the new tags and work out other versions.
- **To give a failed `publish` up,** delete the draft on the Releases page
  and each tag it pushed, such as
  `git push origin :refs/tags/web-<w>_mobile-<m> :refs/tags/v<w> :refs/tags/mobile-v<m>`
  when both apps were bumped.
  The next run makes the versions again.

## Checking a release by hand

Download every file of the release into an empty folder, with `openssl` 3
installed, and run:

```sh
sha256sum -c --strict SHA256SUMS
line=$(grep "^ed25519 <active key id> " SHA256SUMS.sig)
echo "$line" | cut -d' ' -f3 | base64 -d > signature.bin
openssl pkeyutl -verify -pubin -rawin \
  -inkey <checkout>/deploy/keys/release-signing/<active key id>.pem \
  -in SHA256SUMS -sigfile signature.bin
```

`sha256sum` must print `OK` for every file, and `openssl` must print
`Signature Verified Successfully`. From a checkout,
`pnpm release:verify <folder>` does both checks against the pinned keys.

## Rotating the active key

Rotate when you want a fresh key, with the old one safe:

1. In `deploy/keys/release-signing/keys.json`, change the active key's `role`
   to `previous`.
2. Make a new active key with `pnpm release:keygen --role active --private-out
   <path outside the repository>`, and merge the change.
3. In the `release-signing` environment, add the old private key as
   `RELEASE_SIGNING_KEY_PREVIOUS` and put the new one in
   `RELEASE_SIGNING_KEY`. You need the old key's PEM for this; if you no
   longer have it, follow "Losing the active key" instead.
4. For 12 months, each release is signed by both keys (the workflow adds the
   previous key's line whenever that secret is set), so a server still on a
   release from before the rotation, which trusts only the old key, still
   updates.
5. After 12 months, delete `RELEASE_SIGNING_KEY_PREVIOUS` and remove the
   `previous` entry and its `.pem` from `deploy/keys/release-signing/`. A
   server still older than the rotation then updates once by hand.

To add a line by a key that isn't on GitHub, such as the offline backup key,
to a release folder you hold locally, sign it again with
`pnpm release:sign --folder <folder> --key-file <private key> --append`. A
file holds at most 4 lines.

## Losing the active key

If the active key is lost or leaked, the backup key takes over at once. Every
installed release already trusts it, so no server is stranded.

1. In `keys.json`, make the backup key `active`, and remove the old active
   key's entry and its `.pem`: a release pins exactly one active key, and a
   key nobody holds any more shouldn't stay trusted.
2. Make a new backup key with `pnpm release:keygen --role backup
   --private-out <path outside the repository>`, and store it offline as in
   the set-up.
3. Put the old backup's private key in `RELEASE_SIGNING_KEY`, merge the key
   change and cut a release.
4. If the old key leaked, publish a GitHub security advisory telling admins to
   update. Until a server installs the new release, it still trusts the
   leaked key, but the key alone isn't enough: a release must also come from
   this repository's GitHub Releases.

If only the backup key is lost or leaked, make a new backup key, remove the
old entry, and cut a normal release signed by the active key.

## Losing both keys

No new release can then reach a server by itself: every installed release
trusts only the lost keys, so updates from Settings and the install script's
check refuse everything new. Make a new pair of keys, publish a release that
pins them, and tell admins to install it once by hand, checking its key ids
against `deploy/keys/release-signing/` in the repository. After that, updates
work again. There is no shortcut, so keep the backup key safe.

## Trying it locally

A dry run with throwaway keys, from a checkout after `pnpm install`. It
touches neither the pinned keys nor GitHub:

```sh
scratch=$(mktemp -d)
pnpm release:build
pnpm release:assemble --repository owner/nothomealone
pnpm release:keygen --role active --private-out "$scratch/active.pem" --keys-dir "$scratch/keys"
pnpm release:keygen --role backup --private-out "$scratch/backup.pem" --keys-dir "$scratch/keys"
pnpm release:sign --folder dist/release --keys "$scratch/keys" --key-file "$scratch/active.pem"
pnpm release:verify dist/release --keys "$scratch/keys"
rm -rf "$scratch"
```

`release:build` builds both tarballs into `dist/release`; `release:assemble`
adds the OpenAPI files and `install.sh` (rendered with the keys pinned in
`deploy/keys/release-signing/`, none in a checkout, so it refuses to run) and
writes `SHA256SUMS`; `release:verify` exits non-zero on any failure. Both
build for the version in `package.json` (`0.0.0`); give each the same
`--version X.Y.Z` to build another.
