# F-Droid for the Android app

What F-Droid's main repository demands of an app, how other apps keep Google
code out of their F-Droid build, and what that means for ours. Checked
2026-12-15.

## How to read this

- Sources, read on 2026-12-15: f-droid.org docs (Inclusion Policy,
  Anti-Features, Reproducible Builds, Build Metadata Reference, Quick Start
  Guide), `fdroidserver/scanner.py` on master, Google's developer verification
  pages, and the build files of the apps named below. **Unverified** marks what
  came from memory or a secondary source only.
- Push is only a constraint here; the notifications Task chooses it
  ([README](../../notifications/README.md#later-mobile-app)).

## Inclusion rules

- **FLOSS only.** The app and every dependency must be under a licence that
  DFSG, FSF or OSI accepts; being on Maven Central is not enough.
- **No proprietary libraries.** Named in the policy: Google Play Services,
  Firebase, Crashlytics, ad and tracking SDKs. The scanner also flags Play Core
  (app update, review, asset and feature delivery), Play Integrity, ML Kit,
  Google Maps utilities and `com.google.android.libraries.*`. If a feature needs
  one, the app must ship a flavour without it.
- **Built from source by F-Droid**, with a 100 % FLOSS toolchain on Debian
  (OpenJDK, not Oracle's JDK). Each release needs a git tag.
- **Prebuilt binaries** only from trusted Maven repos: Maven Central, Google
  Maven (`maven.google.com`), Gradle plugin portal, JitPack, Sonatype, Clojars.
  Any other repo in a Gradle file is an error.
- **No downloading code** (add-ons, self-update) without opt-in consent. **No
  API keys signed up by F-Droid**; a key in our source ships as is.
- **Quality:** maintained, does what it says, a unique application ID from a
  domain we own, normally 6 months of public development first.

### How the scanner finds non-free code

- Before the build it reads Gradle files and version catalogs
  (`libs.versions.toml`) for known coordinates: `com.google.android.gms`,
  `com.google.firebase`, `com.google.android.play:*`, `com.google.mlkit`.
- It flags binary files in the source (`.jar`, `.aar`, `.so`, `.apk`, Wasm).
  `gradle-wrapper.jar`, `gradlew` and `gradlew.bat` are removed instead: F-Droid
  runs its own Gradle. (That it checks the Gradle download against known
  checksums is **unverified**.)
- After the build it runs `dexdump` on the APK and matches class names
  (`com/google/android/gms`, ...) against its own list plus the Exodus tracker
  list.
- It rejects APKs with extra signing blocks, notably AGP's **dependency
  metadata** block, which is encrypted for Google Play. Turn it off:
  `dependenciesInfo { includeInApk = false; includeInBundle = false }`.
- It flags debuggable or `testOnly` APKs. It runs locally too: `fdroid scanner
  --exit-code app.apk`.

### Anti-Features

Labels, not bans. The current list:

| Anti-Feature | Meaning | For us |
|---|---|---|
| Ads, Tracking | advertising; reports activity by default | no, as long as crash reports stay opt-in and off by default |
| NonFreeNet, TetheredNet | promotes or depends on a proprietary service; on one service instance that can't be replaced | no: the server is our own, FLOSS, and the user picks it |
| NonFreeDep, NonFreeAdd | needs a non-free app installed; promotes non-free apps or add-ons | no |
| NonFreeAssets | non-free art, fonts, sounds | check font and icon licences (Geist and Lucide are open, **unverified** for the exact files) |
| KnownVuln, DisabledAlgorithm, NoSourceSince | security or source problems | no |

- A self-hosted client gets none if the F-Droid build has no FCM; a Google-run
  push relay would earn NonFreeNet, UnifiedPush avoids that.

## Builds, signing and metadata

- **Default:** F-Droid builds and signs the APK with its own key, so users can't
  update between the Play and F-Droid builds. **Reproducible builds:** if its
  build matches our released APK byte for byte, it publishes **our signed APK**
  (`Binaries:` plus `AllowedAPKSigningKeys:` in the metadata); a mismatch skips
  that version. Traps: different JDK, NDK or Gradle; baseline profiles;
  `coreLibraryDesugaring`; `vcsInfo`.
- **Version code:** must rise with each release. F-Droid finds `versionCode` and
  `versionName` by regex in `build.gradle(.kts)` or the manifest and never runs
  Gradle code; a computed version needs `UpdateCheckData` pointing at a file
  with literal values.
- **Updates:** `UpdateCheckMode: Tags` (optionally with a regex such as
  `.*[0-9]$` to skip `-beta` tags) and `AutoUpdateMode: Version`: we bump the
  version and tag, F-Droid picks it up (checked daily).
- **Recipe:** `metadata/<applicationId>.yml` in the `fdroiddata` GitLab repo, as
  a merge request: licence, links, `Repo`, `Builds` (commit, `subdir`, `gradle:
  [fdroid]` for the flavour) and the update fields.
- **Store text in our repo:** `fastlane/metadata/android/en-US/` with
  `short_description.txt` (under 80 characters), `full_description.txt`,
  `images/icon.png`, `images/phoneScreenshots/*.png` and
  `changelogs/<versionCode>.txt` (max 500 characters); pulled each release.
- **Kotlin Multiplatform:** KMP apps build on F-Droid (e.g.
  `de.kitshn.android`); iOS targets are skipped on its Linux builder with a
  warning (`kotlin.native.ignoreDisabledTargets=true` hides it).

## Google developer verification

- Google's pages (FAQ last updated 2026-11-10) say: from 2026-09-30, certified
  devices in **Brazil, Indonesia, Singapore and Thailand** block apps from
  unverified developers installed from the listed "participating stores"; other
  stores and sideloading are not enforced yet. Global rollout is planned for
  **2027**.
- `adb install` needs no verification; an "advanced flow" lets power users
  install unverified apps; "Limited distribution" accounts (students, hobbyists)
  reach up to 50 devices without ID or fee.
- F-Droid campaigns against it (banner on every docs page linking
  keepandroidopen.org). Secondary sources say its answer is developer-signed
  APKs via reproducible builds, so a verified developer's key covers the F-Droid
  copy too (**unverified** as official policy).
- **Not confirmed:** which stores are "participating", whether F-Droid is among
  them, and the 2027 dates per country. For us: we will likely need to register
  as a developer before 2027; reproducible builds signed with our key make one
  key cover every channel.

## Keeping Google code in one flavour

| App | Flavours | Where Google code lives |
|---|---|---|
| Element X Android | `gplay`, `fdroid` (dimension `store`) | `"gplayImplementation"(projects.libraries.pushproviders.firebase)`; UnifiedPush in both |
| Home Assistant Companion | `full`, `minimal` | `app/src/full/` vs `app/src/minimal/` source sets |
| Nextcloud Android | `generic`, `gplay`, `huawei`, `versionDev`, `qa` | `gplayImplementation` with a `gplay` bundle |
| Tusky | `blue`, `green` (colour only) | none: one FLOSS build with UnifiedPush |

The pattern:
- Common code depends on an interface (`PushProvider`, `UpdateChecker`);
  `src/play/` holds the Google implementation, `src/fdroid/` the free one (or a
  no-op). Google artifacts only in `playImplementation(...)`; never in
  `implementation`, `commonMain` or a shared module.
- The `com.google.gms.google-services` plugin, if FCM is used at all, applied
  only for `play` builds, with `google-services.json` kept out of the `fdroid`
  path.

### A check for the build

A Gradle task, run in CI on every change, that fails if the F-Droid runtime
classpath has non-free groups:

```kotlin
val checkFdroidClasspath by tasks.registering {
    val classpath = configurations.named("fdroidReleaseRuntimeClasspath")
    doLast {
        val banned = listOf("com.google.android.gms", "com.google.firebase",
            "com.google.android.play", "com.google.mlkit",
            "com.google.android.datatransport")
        val found = classpath.get().incoming.resolutionResult.allComponents
            .mapNotNull { it.moduleVersion }
            .filter { m -> banned.any { m.group == it || m.group.startsWith("$it.") } }
        if (found.isNotEmpty()) throw GradleException("Non-free in fdroid: $found")
    }
}
```

A second check: build `assembleFdroidRelease` and run `fdroid scanner
--exit-code` on the APK, which uses F-Droid's own lists and catches the
dependency metadata block. (The task above is a sketch, not tried against AGP 9
or the configuration cache.)

### `com.google.*` that is free

| Free (Apache-2.0 unless noted) | Not free |
|---|---|
| `com.google.android.material` (Material Components), `com.google.accompanist` | `com.google.android.gms:*` (Play Services, incl. location, auth, maps) |
| `com.google.crypto.tink`, `com.google.zxing` | `com.google.firebase:*` (incl. FCM, Crashlytics, Analytics) |
| `com.google.guava`, `com.google.code.gson`, `com.google.protobuf` | `com.google.android.play:*` (in-app update, review, integrity) |
| `com.google.dagger` (Dagger, Hilt), `com.google.devtools.ksp` | `com.google.mlkit:*`, `com.google.android.ump` (consent SDK) |
| AndroidX from Google Maven, incl. Media3 core | `com.google.android.libraries.*` (Places, Maps SDK, ...); Media3 / ExoPlayer Cast and IMA extensions |

## Push, as a constraint only

- FCM is Firebase: not allowed in the F-Droid build. UnifiedPush is the usual
  free route: a distributor app on the phone (ntfy, NextPush, ...) delivers
  messages from a server the user picks. Android connector
  `org.unifiedpush.android:connector` 3.3.6 on Maven Central (2026-11-18).
- So the F-Droid build needs UnifiedPush, a persistent connection of our own
  (e.g. the live-updates WebSocket in a foreground service), or no background
  push. The notifications Task chooses.

## What this means for NotHomeAlone

- F-Droid is reachable: our server and client are FLOSS and self-hosted, so no
  Anti-Feature should apply.
- Set up two flavours from the start, `fdroid` and `play` (dimension `store`).
  Put every Google artifact behind `playImplementation` and an interface in
  common code; keep KMP shared modules free of Google code.
- Add the classpath check and `fdroid scanner` on the fdroid APK to CI before
  the first Google dependency arrives; turn off AGP's dependency metadata in the
  `fdroid` flavour (or both).
- Keep `versionCode` and `versionName` as literals in `app/build.gradle.kts`,
  tag every release with a prefix of its own (the server's releases already
  take `v1.2.3`), and keep `fastlane/metadata/android/` in the repo.
- Aim for reproducible builds signed with our key: one signature across F-Droid,
  Play and direct APKs, ready for Google's verification.
- Check each library's licence as it is added (Compose Unstyled is MIT, see
  [compose-unstyled.md](compose-unstyled.md)); paid composables.com material is
  out. Push stays open but must work without FCM in `fdroid`.
