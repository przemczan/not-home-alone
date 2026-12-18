# Releasing the Android app

How the app is set up for release once, how each release is cut and
published to Google Play, F-Droid and GitHub, and what to do with the key.
The decisions are in [0024](decisions/0024-app-releases.md). The server's
releases are separate: [release signing](../installation/release-signing.md).

Steps marked **(you)** are the user's, as maintainer: they need your
accounts, your key or your approval.

## What a release holds

Each GitHub Release `mobile-v<X.Y.Z>` is made on the `main` commit the
workflow checked, and carries:

- `nothomealone-<X.Y.Z>.apk`: the signed F-Droid build, to install directly
- `nothomealone-<X.Y.Z>.aab`: the signed Play bundle
- `SHA256SUMS`, listing both, and `SHA256SUMS.sig`, signed with the server
  releases' ed25519 keys

Its notes hold the store changelog, the API versions the app speaks and the
release certificate's SHA-256. It is never GitHub's latest release, which
stays the newest server release. A server release's notes link to the newest
app release.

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
while the file holds the zeros.

### 4. Set the signing secrets (you)

The `release-signing` environment already exists for server releases
([release signing](../installation/release-signing.md#2-make-the-release-signing-environment)),
with `main` among its branches and you as required reviewer. Add four
environment secrets to it:

```sh
base64 -w0 nothomealone-release.p12
```

- `MOBILE_KEYSTORE_BASE64`: the output of the command above
- `MOBILE_STORE_PASSWORD`: the keystore's password
- `MOBILE_KEY_ALIAS`: `nothomealone`, or the alias you chose
- `MOBILE_KEY_PASSWORD`: the key's password, the same as the store's for
  PKCS12

### 5. Let Prepare mobile release open its pull requests (you)

**Prepare mobile release** pushes a `mobile-release/<version>` branch and
opens its bump pull request. A pull request opened with the workflow's own
token starts no workflow, so its checks wouldn't run. Give it a token of its
own: a
[fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)
with access to this repository only, and the repository permissions
**Contents: Read and write** and **Pull requests: Read and write**. Save it
as the repository secret `MOBILE_RELEASE_PR_TOKEN`, and renew it before it
expires.

Without the secret the workflow still opens the pull request, with its own
token, and says so in a notice: then start the pull request's checks by
hand, for example by closing and reopening it. That needs **Settings ›
Actions › General › Allow GitHub Actions to create and approve pull
requests** ticked.

### 6. Create the app in Play Console (you)

In [Play Console](https://play.google.com/console), under your own developer
account, create the app with the package `com.notnullsoft.nothomealone`.
Fill in what Play asks before a release: the app's access, content rating,
target audience, data safety and privacy policy.

### 7. Enrol in Play App Signing with our own key (you)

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

### 8. Give the workflows a Play service account (you)

1. In Google Cloud, in a project of yours, turn on the Google Play Android
   Developer API, create a service account and a JSON key for it.
2. In Play Console, **Users and permissions › Invite new users**, invite the
   service account's email and give it the app's release rights (release to
   testing tracks and production, manage the store listing).
3. Add the JSON key, whole, as the repository secret
   `PLAY_SERVICE_ACCOUNT_JSON` (**Settings › Secrets and variables ›
   Actions**), then delete the file.

### 9. The first upload and Play's testing rules (you)

Play may refuse uploads through its API until the app's first bundle has been
uploaded by hand. If the workflow's `play` job fails that way, download the signed `.aab` from the first
`mobile-v` release and upload it by hand to the internal testing track; the
workflow can upload after that. Until the app is first published, Play also
accepts only draft releases ("Only releases with status draft may be created
on draft app"): then run [Mobile publish to Play](#promoting-a-release) with
the release, `internal` and `draft`, and roll the draft out in Play Console.
If your developer account must run a closed
test with testers before production, run it with the alpha track (see
[Promoting a release](#promoting-a-release)).

### 10. Register the release key for Google Sign-In (you)

Register the key's SHA-1 once, in an Android OAuth client for
`com.notnullsoft.nothomealone`. With one key, it covers both the builds Play
signs and the ones you upload
([google-sign-in README](../../apps/mobile/google-sign-in/README.md)).

### 11. Submit the F-Droid recipe (you)

After the first release, open a merge request to fdroiddata with
`apps/mobile/fdroid/com.notnullsoft.nothomealone.yml`, `OWNER` replaced with
the repository's GitHub owner. The steps are in
[apps/mobile/fdroid/README.md](../../apps/mobile/fdroid/README.md).

## Each release

### 1. Prepare the release

Open **Actions › Prepare mobile release › Run workflow** on `main`.
semantic-release works out the next version from the Conventional Commits
that touched `apps/mobile`, `packages/contracts` or `packages/translations`
since the last `mobile-v` tag: a breaking change makes a major release, a
`feat` a minor one, a `fix` or `perf` a patch. Commits that touch only the
server, the web app or the docs don't count, and with no commit that calls
for a release, the workflow ends with a notice and opens nothing. The
version starts from the newer of the last `mobile-v` tag and the version in
`build.gradle.kts`, so it is never below either: before the first release,
or while a merged bump waits for its release, it starts from
`build.gradle.kts`.

The workflow then runs `pnpm mobile:bump <version>`. It writes `versionName`
and `versionCode` into `apps/mobile/androidApp/build.gradle.kts`, with
`versionCode = major × 10000 + minor × 100 + patch`, and refuses a version
that isn't higher. It drafts
`apps/mobile/fastlane/metadata/android/{en-US,pl-PL}/changelogs/<versionCode>.txt`
from the same commits. The workflow opens both as the pull request
`chore(mobile): release <version>` from the branch
`mobile-release/<version>`.

On that pull request, edit the drafts into what a member should read, at
most 500 characters each, then merge it like any other change. The
workflows never push to `main`; the version is whatever `main` holds.

`pnpm mobile:bump <version>` still works on a branch of your own, for a
version you choose. The release checks it all the same (see the next step).

### 2. Dry run

Open **Actions › Mobile release › Run workflow** and leave **Dry run**
ticked. It runs every check and build, and stops before signing:

- **check:** semantic-release, with the same config as Prepare mobile
  release (`scripts/release/mobile-release-config.ts`), finds the app's
  commits since the last `mobile-v` tag. `main`'s version must be above that
  tag by at least what they call for: a `feat` merged after a patch bump
  stops the release until it is prepared again. Then `main`'s HEAD must hold
  the version's literals and both changelogs, `mobile-v<version>` must not
  exist yet, and the app's API versions must be offered and not retired by
  the OpenAPI file; then the release tools' tests, `pnpm mobile:check` and
  the release notes;
- **build:** the Play bundle and the F-Droid APK, unsigned, and
  `fdroid scanner` on the APK;
- **rebuild** and **compare:** the F-Droid APK again on another runner, which
  must be byte-identical.

### 3. Release (you)

Run the workflow again from `main`, with **Dry run** unticked. After
**compare**, the **sign** job waits for you: check the version, then
**Review deployments › release-signing › Approve**. Then:

- **sign** signs the APK and the bundle, checks both against
  `release-certificate.txt`, checks F-Droid can copy the APK's signature onto
  its own build, and writes and signs `SHA256SUMS`;
- **publish** tags the checked commit `mobile-v<version>` and makes the GitHub
  Release;
- **play** uploads the bundle to Play's internal track, live, with the store
  listing's texts and images.

If a job fails after **sign**, use **Re-run failed jobs**: the tag is made
only by **publish**, and **play** runs alone.

### 4. Check the internal track (you)

Install the release from the internal testing track on a phone, sign in to a
server and look over the main screens. The sign-in return
([0023](decisions/0023-sign-in-link-on-the-apps-own-scheme.md)) and Google
Sign-In are checked only on a real phone.

### Promoting a release

**Actions › Mobile publish to Play › Run workflow**, with:

- **release:** the tag, such as `mobile-v1.2.0`, or empty for the newest app
  release;
- **track:** `internal`, `alpha` (closed testing), `beta` (open testing) or
  `production`;
- **mode:** `live` sends it to the track's testers at once, `draft` leaves it
  for you in Play Console.

It never builds: it downloads the signed bundle from the GitHub Release and
checks it against the signed `SHA256SUMS`, and a version code Play already
has is moved, not uploaded again. **Production is always a draft:** set the
notes and rollout and publish it in Play Console **(you)**.

### F-Droid

Nothing to do. F-Droid's update check finds the `mobile-v` tag, builds the
`fdroid` flavor from it, and publishes our signed APK once its build matches.
That can take some days.

## Secrets

| Secret                         | Where                               | What                                                     |
| ------------------------------ | ----------------------------------- | -------------------------------------------------------- |
| `MOBILE_KEYSTORE_BASE64`       | `release-signing` environment       | The keystore, `base64 -w0`                               |
| `MOBILE_STORE_PASSWORD`        | `release-signing` environment       | The keystore's password                                  |
| `MOBILE_KEY_ALIAS`             | `release-signing` environment       | The key's alias                                          |
| `MOBILE_KEY_PASSWORD`          | `release-signing` environment       | The key's password                                       |
| `RELEASE_SIGNING_KEY`          | `release-signing` environment       | The ed25519 active key, shared with server releases      |
| `RELEASE_SIGNING_KEY_PREVIOUS` | `release-signing` environment       | The previous ed25519 key, only during a rotation         |
| `PLAY_SERVICE_ACCOUNT_JSON`    | Repository secret                   | The Play service account's JSON key                      |
| `MOBILE_RELEASE_PR_TOKEN`      | Repository secret, optional         | Opens the bump pull request so its checks run            |

Gradle reads `MOBILE_KEYSTORE_FILE`, `MOBILE_STORE_PASSWORD`,
`MOBILE_KEY_ALIAS` and `MOBILE_KEY_PASSWORD` from the environment: all four
sign a local release build, none gives an unsigned one, and a partial set
fails the build. CI sets none and signs in its own job.

## Checking a release

Download the release's four files into an empty folder. Then, from a checkout
of the repository with Node 24:

```sh
node scripts/release/verify.ts <folder>
```

It checks that `SHA256SUMS` lists exactly the folder's files with their
hashes, and that `SHA256SUMS.sig` verifies against the keys pinned in
`deploy/keys/release-signing/`. With `openssl` instead, follow
[checking a release by hand](../installation/release-signing.md#checking-a-release-by-hand),
the same steps as for a server release.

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
3. Fix it in a pull request into `main`, then run the workflow again with the
   same version. The version's tag doesn't exist yet, so no bump is needed.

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
   (**App integrity › App signing**), with PEPK as in setup step 7. Read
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
