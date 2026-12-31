# Releasing the Android app

How the app is set up for release once, how each release is cut and
published to Google Play, F-Droid and GitHub, and what to do with the key.
The decisions are in [0024](decisions/0024-app-releases.md) and
[installation 0025](../installation/decisions/0025-one-release-for-both-apps.md).
The app is released together with the server, by the same workflow:
[release signing](../installation/release-signing.md) covers the server's
side.

Steps marked **(you)** are the user's, as maintainer: they need your
accounts, your key or your approval.

## What a release holds

One GitHub Release, tagged `web-<w>_mobile-<X.Y.Z>`, carries both the server
and the app ([what a release holds](../installation/release-signing.md#what-a-release-holds)).
The app's files are:

- `nothomealone-<X.Y.Z>.apk`: the signed F-Droid build, to install directly
- `nothomealone-<X.Y.Z>.aab`: the signed Play bundle
- `nothomealone-<X.Y.Z>-mapping.txt`: the APK's R8 mapping, to decode a crash trace of that version

The release's one `SHA256SUMS` lists them with the server's files, and
`SHA256SUMS.sig` signs it with the ed25519 release keys. The release is
always GitHub's latest, and always carries the app: when only the server is
bumped, the app's files are carried over from the release that holds its
version.

The app's own updater for the direct APK reads these releases from GitHub
([0026](decisions/0026-in-app-updates-for-the-github-apk.md)). It looks for
`nothomealone-<X.Y.Z>.apk`, `SHA256SUMS` and `SHA256SUMS.sig` in each release,
and takes the version from the tag, `web-<w>_mobile-<X.Y.Z>` or the older
`mobile-v<X.Y.Z>`. For a [beta](#a-beta) it takes the version from the APK's
name. Renaming any of these files, or changing the tag form,
breaks in-app updates for installed apps. The repository it reads comes from
`nha.releaseRepository` in `apps/mobile/gradle.properties`, which CI doesn't
override, so change it only with a matching release repository.

The notes hold the release certificate's SHA-256 and, for a bumped app, the
en-US store changelog and the API versions the app speaks. The app's own tag,
`mobile-v<X.Y.Z>`, is on the release commit: a child of `main`'s HEAD with
the version's literals and store changelogs, which never lands on `main`.

## One-time setup

Do these in order, before the first release.

### 1. Make the release key (you)

On a machine you trust, outside the repository:

```sh
keytool -genkeypair -v -storetype PKCS12 \
  -keystore nothomealone-release.p12 -alias nothomealone \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=NotNullSoft, O=NotNullSoft, C=PL"
```

`keytool` asks for the store password. A PKCS12 keystore has one password,
so the key password is the same. 10000 days is about 27 years: Play asks for
a key valid well past 2033, and the key can't be renewed without a rotation.

### 2. Store it offline (you)

Keep the keystore, its alias and its password in two places you hold, as the
ed25519 backup key is: one in your password manager, one on removable media
kept somewhere safe. See [Key backup](#key-backup).

### 3. Commit the certificate's fingerprint (you)

Read the certificate's SHA-256:

```sh
keytool -list -v -keystore nothomealone-release.p12 -alias nothomealone \
  | sed -n 's/^[[:space:]]*SHA256: //p' | tr -d ':' | tr 'A-F' 'a-f'
```

The result is 64 lowercase hex digits with no colons. From a signed APK,
`apksigner verify --print-certs <apk>` prints the same value on its
`Signer #1 certificate SHA-256 digest:` line.

In one pull request into `main`, put that value:

- as the only line of `apps/mobile/signing/release-certificate.txt`, which
  holds 64 zeros until then;
- as `AllowedAPKSigningKeys` in
  `apps/mobile/fdroid/com.notnullsoft.nothomealone.yml`.

A test fails when the two differ, and the `sign` job refuses every release
that bumps the app while the file holds the zeros.

### 4. Set the signing secrets (you)

The `release-signing` environment already exists for server releases
([release signing](../installation/release-signing.md#2-make-the-release-signing-environment)),
with `main` as its only branch and you as required reviewer. Add four
environment secrets to it:

```sh
base64 -w0 nothomealone-release.p12
```

- `MOBILE_KEYSTORE_BASE64`: the output of the command above
- `MOBILE_STORE_PASSWORD`: the keystore's password
- `MOBILE_KEY_ALIAS`: `nothomealone`, or the alias you chose
- `MOBILE_KEY_PASSWORD`: the key's password, the same as the store's for
  PKCS12

### 5. Create the app in Play Console (you)

In [Play Console](https://play.google.com/console), under your own developer
account, create the app with the package `com.notnullsoft.nothomealone`.
Fill in what Play asks before a release: the app's access, content rating,
target audience, data safety and privacy policy. The privacy policy is
<https://notnullsoft.pl/nothomealone/privacy-policy/>. Location needs its own
declarations and a video: see
[location/play-submission.md](../location/play-submission.md).

### 6. Enrol in Play App Signing with our own key (you)

Play must sign with our key, not one it makes, so every store carries the
same certificate.

1. Open **Test and release › App integrity › App signing** (or Play's prompt
   at the first release) and choose to use your own key, exported from a Java
   keystore.
2. Download Play's PEPK tool and its encryption public key from that page,
   and run the command Play shows there against `nothomealone-release.p12`
   and the alias.
3. Upload the encrypted file PEPK writes, then delete it.

Don't register a separate upload key: our key is both the upload key and
Play's app-signing key. Check the SHA-256 Play shows for the app-signing key
against `release-certificate.txt`.

### 7. Give the workflows a Play service account (you)

1. In Google Cloud, in a project of yours, turn on the Google Play Android
   Developer API, create a service account and a JSON key for it.
2. In Play Console, **Users and permissions › Invite new users**, invite the
   service account's email and give it the app's release rights (release to
   testing tracks and production, manage the store listing).
3. Add the JSON key, whole, as the repository secret
   `PLAY_SERVICE_ACCOUNT_JSON` (**Settings › Secrets and variables ›
   Actions**), then delete the file.

### 8. The first upload and Play's testing rules (you)

Play may refuse uploads through its API until the app's first bundle has been
uploaded by hand. If Release's `play` job fails that way, download the
signed `.aab` from the first release that bumped the app and upload it by
hand to the internal testing track; the workflows can upload after that.
Until the app is first published, Play also accepts only draft releases
("Only releases with status draft may be created on draft app"): then run
[Publish to Play](#promoting-a-release) with the release, `internal` and
`draft`, and roll the draft out in Play Console.
If your developer account must run a closed
test with testers before production, run it with the alpha track (see
[Promoting a release](#promoting-a-release)).

### 9. Register the release key for Google Sign-In (you)

Register the key's SHA-1 once, in an Android OAuth client for
`com.notnullsoft.nothomealone`. With one key, it covers both the builds Play
signs and the ones you upload
([google-sign-in README](../../apps/mobile/google-sign-in/README.md)).

### 10. Submit the F-Droid recipe (you)

On hold: see [F-Droid](#f-droid) below. When F-Droid releases go ahead, open
a merge request to fdroiddata with
`apps/mobile/fdroid/com.notnullsoft.nothomealone.yml`, `OWNER` replaced with
the repository's GitHub owner. The steps are in
[apps/mobile/fdroid/README.md](../../apps/mobile/fdroid/README.md).

## Play Console App access

Play's reviewers must be able to sign in. In Play Console › App content ›
App access, choose **All or some functionality is restricted** and add
instructions with:

- the demo server's https address, typed on the app's first screen;
- the reviewer's username and password;
- that sign-in opens in the browser and needs no second factor, because the
  server runs in demo mode.

The demo server is a separate one that runs
[demo mode](../guides/demo-mode.md); never put the family's real server in
the form. It must run a release whose API version the submitted app speaks
(the [version prompt](decisions/0018-version-prompt.md)). Keep the server and
the reviewer's account up while a review is pending.

## Each release

The app is released by the **Release** workflow
(`.github/workflows/release.yml`), together with the server. The server's
side, the jobs it shares and what to do when one fails are in
[release signing](../installation/release-signing.md#cutting-a-release).

### 1. The version

Release works out the app's version from its own tags and commits
(`scripts/release/app-versions.ts`). It reads the Conventional Commits that
touched `apps/mobile`, `packages/contracts` or `packages/translations` since
the last `mobile-v` tag: a breaking change makes a major release, a `feat` a
minor one, a `fix` or `perf` a patch. Commits that touch only the server,
the web app or the docs don't count. With no commit that calls for one, the
app isn't bumped: the release carries its files over from the release that
holds its version, and nothing goes to Play or F-Droid. Before the first
release, the version starts from the literals in `build.gradle.kts`.

`versionCode` is `(major × 10000 + minor × 100 + patch) × 100 + 99` for a
release, and ends in the beta's number, 01 to 98, for a [beta](#a-beta):
0.11.0-beta.1 is 110001 and 0.11.0 is 110099. So minor and patch go up to 99.
Releases up to 0.10.0 had the shorter code without the last two digits. The
scheme can't go back to it once a build with a new code is on Play
([0024](decisions/0024-app-releases.md)).

### 2. The changelogs

Release has two optional fields, `mobile_changelog_en` and
`mobile_changelog_pl`: the app's "What's new" text on Play, in English and
Polish. Each is one line in the form: write `\n` to start a new line. Each
may be at most 500 characters; a longer one stops the run.

Left empty, a changelog is drafted from the subjects of the app's `feat` and
`fix` commits since the last `mobile-v` tag, as "New:" and "Fixed:" bullets,
cut to 500 characters. The Polish draft keeps the commits' English text under
Polish headings, so give the Polish changelog by hand. A dry run shows the
en-US changelog in the release's notes, in the run's summary.

### 3. The release commit

For a bumped app, `tools/mobile-release/src/bump.ts` writes `versionName`
and `versionCode` into `apps/mobile/androidApp/build.gradle.kts` and the
changelogs into
`apps/mobile/fastlane/metadata/android/{en-US,pl-PL}/changelogs/<versionCode>.txt`,
on `main`'s HEAD. Release commits that as `chore(mobile): release
<version>`, the release commit, and every app job builds from it. The
`publish` job pushes it as the tag `mobile-v<version>` alone: it never lands
on `main`.

So **`main`'s literals and fastlane changelogs don't follow the releases.**
They stay at the last version written by hand, and local and debug builds
show that old `versionName`. Leave them: `bump.ts` refuses a version that
isn't above them. The released literals and changelogs are at the
`mobile-v` tags.

### 4. Dry run

Open **Actions › Release › Run workflow** and leave **Dry run** ticked, as it
is by default. For a bumped app it runs every check and build, and stops
before signing:

- **Work out the versions:** the version, the API versions the app speaks,
  which the OpenAPI files must offer and not mark retired, the release
  commit, and the release's notes;
- **Check the Android app** (`mobile-check`): the release tools' tests and
  `pnpm mobile:check`, on the release commit; when it fails, the run keeps
  the test reports and any screenshot differences as the artifact
  `mobile-check-reports-<attempt>`;
- **Build** (`mobile-build`): the Play bundle and the F-Droid APK, unsigned,
  and `fdroid scanner` on the APK;
- **Build again** (`mobile-rebuild`) and **compare** (`mobile-compare`): the
  F-Droid APK again on another runner, which must be byte-identical.

### 5. Release (you)

Run the workflow again from `main`, with **Dry run** unticked and the same
changelogs. After every check and build, the **sign** job waits for you:
check the versions and the notes in the run's summary, then **Review
deployments › release-signing › Approve**. Then:

- **sign** signs the APK and the bundle, checks both against
  `release-certificate.txt`, checks F-Droid can copy the APK's signature onto
  its own build, and writes and signs the one `SHA256SUMS` of the release;
- **publish** pushes `mobile-v<version>` on the release commit and the
  release's own tag, and makes the GitHub Release;

Release sends no stable release to Play: that is Publish to Play, by hand, below.

If **publish** fails, use **Re-run failed jobs** on that run; a
new run would find the tags already pushed
([when a job fails](../installation/release-signing.md#when-a-job-fails)).

### 6. Send it to Play and check the internal track (you)

Run Publish to Play (below) with track `internal`, mode `live` and **listing** ticked,
then install the release from the internal testing track on a phone, sign in to a
server and look over the main screens. The sign-in return
([0023](decisions/0023-sign-in-link-on-the-apps-own-scheme.md)) and Google
Sign-In are checked only on a real phone.

### A beta

A beta run of Release ([0026](../installation/decisions/0026-beta-releases.md),
[how to start one](../installation/release-signing.md#a-beta)) builds the app
too when commits since its last release call for a new version, as
`<next version>-beta.<N>`. Otherwise it carries the last release's files.

- **Checks, signing and changelogs** are a release's, and the notes name the
  app's beta version and its changes.
- **Its tag** is `mobile-beta-v<X.Y.Z>-beta.<N>`, on its release commit.
  F-Droid looks for `mobile-v` tags only, and the next stable version doesn't
  count betas.
- **On Play:** the `play-beta` job sends the bundle to the internal track,
  live, once the pre-release is public. The store listing isn't touched.
- **If `play-beta` fails,** the pre-release stays. Use **Re-run failed jobs**,
  or run Publish to Play with the pre-release's tag, such as `v1.30.0-beta.1`,
  and track `internal`. Any other track is refused.
- **From GitHub:** App updates offers betas only with **Include beta
  versions** on, on that phone. 0.10.0 and older have no such switch: install
  the first beta by hand, or from the internal track.
- **Going back** to the last stable release needs an uninstall: Android
  refuses a lower version code.

#### When a beta is refused

- **"below 0.11.0-beta.1, which is already out":** the commits now call for a
  lower version than a beta testers have, as when a `feat` was reverted after
  its beta. Their phones would refuse it, so the run stops, the server's beta
  too. Make a stable release, which still goes out at its own version, or
  wait until the next version is above that beta. Testers on it get no update
  until a version above it is out; to move sooner, they uninstall the app and
  install the stable release.
- **"at most 98 betas":** the version code has no room for a 99th beta of one
  version. Make the stable release.

### Promoting a release

**Actions › Publish to Play › Run workflow**
(`.github/workflows/publish-to-play.yml`), with:

- **release:** the release's tag, such as `web-1.2.3_mobile-0.4.0`, an older
  app release's `mobile-v0.4.0`, or a [beta](#a-beta)'s, for `internal` only;
  empty for the newest release, which always carries the newest stable app;
- **track:** `internal`, `alpha` (closed testing), `beta` (open testing) or
  `production`;
- **mode:** `live` sends it to the track's testers at once, `draft` leaves it
  for you in Play Console;
- **listing:** also updates the store listing's texts and images from the app's
  tag; leave it unticked when only the track changes, as when promoting. A
  beta never updates it.

It never builds: it downloads the whole GitHub Release and verifies it
against its signed `SHA256SUMS`, and a version code Play already has is
assigned to the track, not uploaded again. Its changelogs, listing and pinned
signing keys are those at the app's tag, `mobile-v<version>` or a beta's
`mobile-beta-v<version>`. Its scripts are those of the branch the workflow runs
from, so a fix on `main` also works for a release made before it: start a new
run from `main`, as **Re-run failed jobs** uses the old run's commit.
**Production is always a draft:** set the notes and rollout and publish it in
Play Console **(you)**.

#### When the changes weren't sent for review

The job summary says **not sent for review** when Play took the release but
won't send the app's changes for review by itself, which can happen after it
rejected an earlier version. The run passed, but nothing reaches testers or users
yet **(you)**:

1. For a draft, set its notes and rollout and publish it in Play Console.
2. Open **Publishing overview** in Play Console, fix any problem it names, and
   send the changes for review.

### F-Droid

On hold. F-Droid's recipe finds the `mobile-v` tag and builds the `fdroid`
flavor from it, which still works. But its `Binaries` URL,
`releases/download/mobile-v%v/nothomealone-%v.apk`, names a GitHub Release
tagged `mobile-v<version>`, and the APK is now on the combined
`web-<w>_mobile-<m>` release, so F-Droid can't fetch our signed APK to
compare. The recipe is left as it is, and F-Droid releases wait for your
decision **(you)**: whether F-Droid signs the app with its own key, which
drops `Binaries` but puts a second certificate on members' phones
([installation 0025](../installation/decisions/0025-one-release-for-both-apps.md)).
Release still builds the F-Droid APK twice and checks it is reproducible.

## Secrets

| Secret                         | Where                               | What                                                     |
| ------------------------------ | ----------------------------------- | -------------------------------------------------------- |
| `MOBILE_KEYSTORE_BASE64`       | `release-signing` environment       | The keystore, `base64 -w0`                               |
| `MOBILE_STORE_PASSWORD`        | `release-signing` environment       | The keystore's password                                  |
| `MOBILE_KEY_ALIAS`             | `release-signing` environment       | The key's alias                                          |
| `MOBILE_KEY_PASSWORD`          | `release-signing` environment       | The key's password                                       |
| `RELEASE_SIGNING_KEY`          | `release-signing` environment       | The ed25519 active key, which signs the whole release    |
| `RELEASE_SIGNING_KEY_PREVIOUS` | `release-signing` environment       | The previous ed25519 key, only during a rotation         |
| `PLAY_SERVICE_ACCOUNT_JSON`    | Repository secret                   | The Play service account's JSON key                      |

Publish to Play reads `PLAY_SERVICE_ACCOUNT_JSON`, which Release passes it for
a beta;
only the `sign` job reads the `release-signing` secrets.

Gradle reads `MOBILE_KEYSTORE_FILE`, `MOBILE_STORE_PASSWORD`,
`MOBILE_KEY_ALIAS` and `MOBILE_KEY_PASSWORD` from the environment: all four
sign a local release build, none gives an unsigned one, and a partial set
fails the build. CI sets none and signs in its own job.

## Checking a release

Download every file of the release into an empty folder: `verify.ts` wants
the server's files too, as `SHA256SUMS` lists both apps'. Then, from a checkout
of the repository with Node 24:

```sh
node scripts/release/verify.ts <folder>
```

It checks that `SHA256SUMS` lists exactly the folder's files with their
hashes, and that `SHA256SUMS.sig` verifies against the keys pinned in
`deploy/keys/release-signing/`. With `openssl` instead, follow
[checking a release by hand](../installation/release-signing.md#checking-a-release-by-hand),
the same steps as for the server's files.

Then check the APK's certificate:

```sh
apksigner verify --print-certs nothomealone-<X.Y.Z>.apk
```

It must print one signer, whose `certificate SHA-256 digest` is the value in
`apps/mobile/signing/release-certificate.txt` and in the release's notes.
`apksigner` is in the Android SDK's build tools.

## When the reproducibility check fails

The **compare** job fails when the two builds of the F-Droid APK differ. The
release stops before signing, nothing is tagged or published, and F-Droid
gets nothing until it is fixed.

1. Download the `mobile-diffoscope` artifact from the run. It says which files
   in the APK differ and how.
2. Find what depends on the machine, the time or a cache: a timestamp, a
   path, the order of files, a generated file, a dependency that isn't
   pinned.
3. Fix it in a pull request into `main`, then run Release again. Nothing was
   tagged, so it works out the version again from the app's last tag.

If F-Droid's own build of a published release doesn't match ours, it doesn't
publish that version. Fix the cause the same way and release a new version.

We don't switch to F-Droid signing with its own key, or to our own F-Droid
repository, on our own: either would put a second certificate on members'
phones. That is a decision for the user, in a new ADR.

## Key backup

The keystore is the only thing that lets an installed app update. Keep it, its
alias and its password offline, in two places you hold:

- your password manager, with the keystore as an attachment;
- removable media, kept somewhere safe, apart from the computer.

GitHub's secrets can't be read back, so they aren't a backup. Check once a
year that both copies open (`keytool -list -keystore <file>`) and that their
SHA-256 matches `release-certificate.txt`.

## Key rotation

Rotate only with a reason, such as a key that may have leaked while you still
hold it. This is an outline: check each step against the current
documentation of `apksigner`, Play and F-Droid before you start.

1. Make a new key as in setup step 1, and back it up offline.
2. Make a signing lineage from the old key to the new one with
   `apksigner rotate`, and sign releases with `apksigner sign --lineage`, so
   APK Signature Scheme v3 lets installed apps accept the new key. Android
   8.x doesn't read v3 and keeps checking the old key's signature.
3. Change the workflow's **sign** job and `check-certificate.ts`, which now
   accept exactly one signer, to sign with the lineage and check the new
   certificate.
4. In Play Console, request an app-signing key upgrade
   (**App integrity › App signing**), with PEPK as in setup step 6. Read
   Play's help for which installs get the new key.
5. In one pull request, put the new SHA-256 in `release-certificate.txt` and
   the recipe; then update `AllowedAPKSigningKeys` in fdroiddata, and make
   sure F-Droid accepts the rotated signature.
6. Register the new key's SHA-1 for Google Sign-In, and keep the old one
   until no supported install carries it.
7. Replace the four `MOBILE_*` secrets.

## Losing the key

If the keystore or its password is lost and no backup opens:

- **Play installs** keep updating only if Play upgrades its app-signing key;
  ask through Play Console's app signing page and Play's support.
- **F-Droid and APK installs** can't update any more. Members must uninstall
  the app and install one signed with a new key; the app's data on the phone
  is lost, though everything on the server stays.
- Make a new key, commit its fingerprint, set the secrets, update fdroiddata
  and Google Sign-In, release, and tell members what to do.

If the key leaked, do the same and treat every release since the leak as
suspect. There is no shortcut, so keep the backup safe.
