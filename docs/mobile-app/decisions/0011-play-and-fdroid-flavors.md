# 0011: `play` and `fdroid` flavors, with Google libraries only in `play`

The Android app has two flavors, `play` and `fdroid`. Every Google library
that isn't free software lives only in the `play` source set, so the F-Droid
build contains no Google libraries, and a check fails the build if one gets
in.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

F-Droid builds every app from source and accepts only free software: no Google
Play Services, Firebase (FCM included), Play Core, ML Kit or Maps. Its scanner
reads the Gradle files and the APK, and rejects AGP's dependency-metadata
block. Free `com.google.*` libraries (AndroidX, Material Components, Tink,
Guava) are fine. Apps like Element X and Nextcloud keep Google code in one
flavor behind an interface. F-Droid reads `versionCode` and `versionName` as
literals and finds releases by git tag
([f-droid.md](../research/f-droid.md)). AGP 9's KMP library plugin has no
flavors, so flavors live in `androidApp`
([0001](0001-kmp-project-layout.md)). How push reaches phones is still open
([notifications README](../../notifications/README.md#later-mobile-app)).

## Decision

- **Flavors:** `play` and `fdroid`, in one dimension `store`, both from the
  same `shared` code and the same SDK levels
  ([0008](0008-minimum-android-version.md)).
- **The F-Droid build contains no Google libraries** other than the free ones
  F-Droid accepts (AndroidX, Tink and the like): no Play Services, Firebase,
  Play Core, ML Kit, Maps, or Google's consent or integrity libraries.
- **Where Google code lives:** only in `androidApp/src/play/`, added with
  `playImplementation`. `shared`, `api-client` and `commonMain` never depend
  on one. Common code sees an interface (a push provider, an in-app review),
  bound per flavor through Koin ([0009](0009-di-and-navigation.md)); the
  `fdroid` binding is free or does nothing.
- **Checks:**
  - a Gradle task in `mobile:check` fails when `fdroidReleaseRuntimeClasspath`
    holds `com.google.android.gms`, `com.google.firebase`,
    `com.google.android.play`, `com.google.mlkit`,
    `com.google.android.datatransport`, `com.google.android.ump` or
    `com.google.android.libraries`;
  - CI's release of the app runs `fdroid scanner --exit-code` on the
    `fdroid` APK.
- **F-Droid's needs:** AGP's dependency metadata is off in `fdroid`;
  `versionCode` and `versionName` are literals in `androidApp`; store texts
  sit in `apps/mobile/fastlane/metadata/android/`.
- **Release tags:** an app release is tagged `mobile-v<versionName>`, and
  F-Droid's recipe checks only those (`UpdateCheckMode: Tags ^mobile-v`).
  The server's releases already take `v<version>` (then set in
  `.releaserc.json`, since removed by
  [installation 0025](../../installation/decisions/0025-one-release-for-both-apps.md)),
  so a plain `v` tag would let F-Droid build the app at a server release.
- **Signing:** builds aim to be reproducible, so F-Droid can publish our own
  signed APK and one key covers F-Droid, Play and a direct download.
- **Push:** whatever the notifications domain decides must work in `fdroid`
  with no FCM; only its Google part may sit in `play`. The decision is
  [notifications'](../../notifications/README.md#later-mobile-app).
- **Licences:** every library added to the app is checked to be free
  software first, as Compose Unstyled is
  ([0002](0002-compose-unstyled-components.md)).

## Reasons

- F-Droid matters to a self-hosted family app's users, and its rule can only
  be kept by keeping Google code out of the shared modules from the start.
- An interface per Google feature keeps the `play` extras optional, so the
  two builds behave the same everywhere else.
- A classpath check fails at the change that adds a library, long before
  F-Droid's own build would.
- One signing key across stores means a member can switch store without
  reinstalling, and prepares for Google's developer verification.

## Alternatives rejected

- **Only one free build, for both stores:** simplest, but rules out FCM in
  the Play build before the push decision is made.
- **Only a Play build:** shuts out families who avoid Google.
- **Separate repositories or a fork for F-Droid:** two codebases for one app.
- **Relying on F-Droid's scanner alone:** finds the problem only at release.
