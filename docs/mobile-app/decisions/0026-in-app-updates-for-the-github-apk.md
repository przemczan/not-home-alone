# 0026: In-app updates for the APK from GitHub

The direct APK from GitHub updates itself: an App updates screen lists the
app's versions on GitHub, checks the one the member picks against the release's
signed `SHA256SUMS`, and hands it to Android's installer. Play and F-Droid
installs keep updating through their stores.

- **Status:** amended, 2026-12-25, in [QR code for app download](/tasks/b984797a-61c7-4583-b08c-969d0b4f7c26): About also reads the release list, to share the app. Amended, 2026-12-24, in [Beta releases build the Android app too, with its own beta version](/tasks/172b9978-4e12-42e0-b662-d421416ffdcd): betas, for a phone that includes them. Amended, 2026-12-23, in [Move Settings, Profile and sign-in to the new design](/tasks/20c6af63-465f-4681-b8b5-8af5204800a6): a version opens its notes and its install from the dock. Accepted, 2026-12-20, in [Update mobile app from app](/tasks/0ed7ca4a-e86f-4af3-8c5c-e4a34c313f10).

## Context

The app ships through Play, F-Droid and as a direct APK
([0011](0011-play-and-fdroid-flavors.md),
[0024](0024-app-releases.md)). The version prompt sends the direct APK's
members to a download page ([0018](0018-version-prompt.md)), where they find
the file, download it and open it by hand.

The APK on GitHub is the `fdroid` flavor, and F-Droid builds the same flavor
from source. Each release's `SHA256SUMS` lists the APK and is signed with
ed25519 ([installation 0013](../../installation/decisions/0013-release-signing.md),
[installation 0025](../../installation/decisions/0025-one-release-for-both-apps.md)).
Google Play's policy forbids an app that updates itself from declaring
`REQUEST_INSTALL_PACKAGES`.

## Decision

- **Who gets it:** only the `Download` build: the `fdroid` APK installed by
  neither Play nor an F-Droid client (`AppUpdateSource`,
  `AppInfo.updatesInApp()`). For everyone else, About's "App updates" row only
  names the store that updates the app.
- **Where it shows:** About gets an "App updates" row that opens the App
  updates screen. "Check for updates" stays as the server check, and its
  newer-app snackbar's "Update now" opens App updates. Today's newer-app row
  and "Update by {{date}}", and 12.1's "Download the update", open it too. 12.1 sits outside the
  shell, so it shows App updates full screen, and back returns to 12.1.
- **The screen:** the newer version, or the installed one when none is newer,
  then the app versions on GitHub, newest first, one row per version with its
  date. "Install <version>" in the dock installs the newest when it is newer than the installed one. A tap
  on a row opens that version's notes and its own install in the dock. Loading, empty, offline and error follow
  [0017](0017-loading-empty-error-offline.md).
- **Older versions:** listed, and opening one says that
  Android can't install an older version over a newer one, so going back needs
  an uninstall first. The app has no uninstall path: losing the session and
  the settings on a quiet tap is worse than not being able to go back.
- **The release list:** `GET https://api.github.com/repos/<repository>/releases`,
  100 per page, at most 10 pages, with no token.
  - A release counts when it has `nothomealone-<m>.apk`, `SHA256SUMS` and
    `SHA256SUMS.sig`. `<m>` comes from the tag, `web-<w>_mobile-<m>` or the
    older `mobile-v<m>`.
  - Drafts are skipped. Versions compare as semver.
  - A prerelease counts only while the phone includes betas and its APK is a
    beta. `<m>` then comes from the APK's name, as the tag, `v<w>-beta.<N>`,
    names the server's version only. One that carries the stable app over adds
    nothing.
  - A version appears once, at the earliest release that holds its APK, as
    later combined releases carry the files over.
- **Include beta versions:** a switch on App updates, off by default, kept on
  the phone and apart from the server's setting. Only the `Download` build has
  it. A phone on a beta with it off is offered no further beta, but still the
  stable release after it.
- **The repository:** the Gradle property `nha.releaseRepository`
  (`przemczan/not-home-alone`) in `apps/mobile/gradle.properties`, passed to
  the app as `BuildConfig.RELEASE_REPOSITORY` and read as
  `AppInfo.releaseRepository`. CI doesn't override it: F-Droid builds from
  source, so the committed value must be what is in the APK on GitHub.
- **Verification:** the app downloads the release's `SHA256SUMS` and
  `SHA256SUMS.sig` and verifies the ed25519 signature (Tink's
  `Ed25519Verify`) against public keys pinned in the app. It then downloads
  the APK into `cacheDir/app-updates`, with progress, and checks its SHA-256
  against the signed list. A missing file, a bad signature, an unlisted APK or
  a hash mismatch stops the install with a clear message and deletes the APK.
  Android also refuses an APK signed with another certificate.
- **Pinned keys:** generated at build time by the Gradle task
  `:shared:generatePinnedReleaseSigningKeys` from
  `deploy/keys/release-signing/keys.json` and its PEM files. The task checks
  that each key id is the first 16 hex digits of the SHA-256 of the raw key,
  as `packages/update-helper`'s `pinned-keys.ts` does. The server and the app
  have one source of keys.
- **Install:** `AppInstaller` is an interface in `commonMain`, bound per
  platform through Koin ([0011](0011-play-and-fdroid-flavors.md)).
  `AndroidAppInstaller` writes the APK to a `PackageInstaller` session and
  commits it with an explicit, mutable `PendingIntent` to a receiver
  registered not exported.
  - `STATUS_PENDING_USER_ACTION` starts Android's confirmation.
  - `SUCCESS` means installed; Android usually restarts the app.
  - `FAILURE_ABORTED` means the member cancelled. Any other status is a
    failure, shown on the screen with Android's message.
  - Cached APKs are deleted after every try, and again when App updates
    opens, since an install that succeeds ends the app before it can.
- **Install permission:** if `canRequestPackageInstalls()` is false, the
  screen says why and opens `ACTION_MANAGE_UNKNOWN_APP_SOURCES` for the app.
  Back on the screen, the install goes on.
- **The manifest:** `REQUEST_INSTALL_PACKAGES` is declared only in
  `apps/mobile/androidApp/src/fdroid/AndroidManifest.xml`. The Gradle task
  `:androidApp:checkPlayManifest`, part of `mobileCheck` (`pnpm mobile:check`),
  fails when the Play build's merged manifest declares it.
- **Sharing the app:** About's "Share the app" shows a QR code for another
  phone. In the `Download` build it reads the same release list, only once its
  panel opens, and the code holds the newest stable APK's address, as the
  APK's name and tag hold its version. Betas are never shared, even from a
  phone that includes them. When GitHub can't be reached, refuses, lists no
  version or takes over 5 s, the code holds
  `https://github.com/<repository>/releases/latest`, which always carries the
  app ([releasing](../releasing.md)). Play and F-Droid installs share their
  store's page and never ask GitHub. The iPhone app shares the APK as the
  `Download` build does, for an Android phone, as no address installs the app
  on another iPhone ([0033](0033-ios-app.md)). The code is drawn on the phone
  with QRose, so no address goes to a QR service.
- **Not done:** automatic background checks and update notifications. The
  member opens App updates.

## Reasons

- A member of a family isn't expected to find a release page and pick a file.
  One screen, one button, is the whole job.
- GitHub's list is the one place that holds every version and its notes, and
  it needs no server of ours or the family's.
- The signed `SHA256SUMS` is the trust root already used for the server, so
  the app adds no new key or format. Pinning the keys in the app means a
  tampered release or a hijacked download fails closed.
- Generating the pinned keys from `deploy/keys/release-signing` leaves no copy
  to forget.
- The permission in the `fdroid` manifest only keeps the Play build inside
  Google's policy, and the check makes a slip fail the build.
- Hiding older versions would leave a member wondering where they went; showing
  them with the reason answers it.

## Alternatives rejected

- **Opening the release page in the browser (0018's download):** the member
  still finds, downloads and installs the file by hand, and nothing checks it
  but Android.
- **A GitHub token in the app:** it would ship in every APK, and anyone could
  take it.
- **A separate update manifest on our own server:** a new service to run for
  data GitHub already holds.
- **Trusting the hash on the release page alone:** a tampered release changes
  both the APK and the hash. The signature is what a tamperer can't forge.
- **Uninstalling for the member, to go back:** it drops the session and the
  settings on one tap.
- **`REQUEST_INSTALL_PACKAGES` in the main manifest:** Google Play rejects
  self-updating apps that declare it.

## Consequences

- The same APK is what F-Droid builds, so the updater ships in it. For an
  install from an F-Droid client it stays hidden, and F-Droid updates it.
- The app depends on the release's file names and tags. Renaming
  `nothomealone-<m>.apk`, `SHA256SUMS` or `SHA256SUMS.sig`, or changing the
  tag form, breaks updates for installed apps
  ([releasing](../releasing.md#what-a-release-holds)).
- GitHub's unauthenticated limit is 60 requests an hour per IP. A family
  behind one address, opening App updates often, can meet it; the screen then
  shows its error state, and "Share the app" its latest release page.
- On some Android versions, granting "install unknown apps" restarts the app's
  process, so the member may need to tap Install again.
- Rotating a key in `deploy/keys/release-signing` reaches the app with its
  next release. An installed app trusts only the keys it shipped with, so
  while a release is signed by both the old and the new key, apps from before
  the rotation still update. Once the old key goes, they update once by hand
  ([rotating the active key](../../installation/release-signing.md#rotating-the-active-key)).
- A fork that builds the app changes `nha.releaseRepository` and the keys
  folder together.
