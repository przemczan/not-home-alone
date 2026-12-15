# 0001: A Kotlin Multiplatform project in `apps/mobile`, with Gradle beside pnpm

The mobile app is one Gradle build in `apps/mobile`: a `shared` Kotlin
Multiplatform module with the Compose Multiplatform UI, and an `androidApp`
module. iOS is added later as targets and an `iosApp` folder.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

The architecture keeps a later mobile app as another `apps/*` on the same
API ([architecture 0006](../../architecture/decisions/0006-api-shape-and-versioning.md),
[0011](../../architecture/decisions/0011-checks-and-tooling.md)). The rest of
the monorepo is pnpm on Node 24, and its checks are `pnpm lint`, `typecheck`,
`format:check`, `test` and `build`. AGP 9 no longer lets one module be both a
Kotlin Multiplatform library and an Android app, and its KMP library plugin
has no flavors. The launcher of the Gradle wrapper needs a JVM to start
([kmp-stack.md](../research/kmp-stack.md#project-layout)).

## Decision

- **Stack:** Kotlin Multiplatform with Compose Multiplatform, the versions of
  [kmp-stack.md](../research/kmp-stack.md#versions-checked) as the starting
  point: Kotlin 2.4.x until the compiler plugins support 2.5, Compose
  Multiplatform 1.12.x, AGP 9.5.x, Gradle 9.9.x, JDK 21.
- **Tree:**

  ```
  apps/mobile/
    settings.gradle.kts, build.gradle.kts, gradle.properties
    gradlew, gradlew.bat, gradle/wrapper/, gradle/libs.versions.toml
    gradle/gradle-daemon-jvm.properties
    package.json            pnpm scripts that call Gradle
    shared/                 KMP library: domain, data, UI (commonMain)
      src/commonMain/       everything that isn't platform code
      src/androidMain/      Android `actual`s: secure storage, file access
      src/commonTest/
    api-client/             generated client, committed (0004)
    androidApp/             com.android.application: entry point, flavors (0011)
    fastlane/metadata/android/
  ```

- **Platform code** sits behind an interface or `expect`/`actual` in `shared`;
  `commonMain` never imports `android.*` or `java.*`. Every library used in
  `commonMain` must list iOS targets.
- **iOS later** adds `iosArm64()` and `iosSimulatorArm64()` to `shared` and
  `api-client`, an `iosMain` source set with the `actual`s, and an `iosApp/`
  Xcode project. Callers in `commonMain` don't change.
- **Gradle in the workspace:** the wrapper is committed and pins Gradle, as
  `packageManager` pins pnpm. Every version and plugin is in
  `libs.versions.toml`. The daemon's JDK is pinned to 21 by
  `gradle-daemon-jvm.properties`, and the compile JDK by `jvmToolchain(21)`,
  with the foojay resolver 1.0.0 to download them.
- **pnpm scripts:** `apps/mobile/package.json` has no `build`, `test` or
  `typecheck` script, so the root's recursive `pnpm -r` runs never reach
  Gradle. The root has `mobile:check` (ktlint, unit and UI tests, the
  generated-code checks of [0004](0004-generated-api-client.md) and
  [0011](0011-play-and-fdroid-flavors.md)) and `mobile:build` (the debug
  APKs of both flavors). Both go through one small script that first looks
  for a Java 17 or newer and, without one, stops with a message naming
  JDK 21.
- **Lint:** ktlint through the kotlinter Gradle plugin, reading the repo's
  `.editorconfig`. detekt is added by a later ADR once detekt 2 is stable.
- **The Project's checks:** `pnpm lint`, `typecheck`, `format:check`, `test`
  and `build` stay as they are and need no JDK; `pnpm test` still covers the
  generators that write Kotlin from Node ([0003](0003-one-token-source.md),
  [0007](0007-translations-on-mobile.md)). The run environment's image gets
  JDK 21, and `mobile:check` becomes a Project command of its own. CI's
  "Build and check" job installs JDK 21 and runs `pnpm mobile:check`.

## Reasons

- One `shared` module keeps the UI and logic in `commonMain`, where iOS reuses
  them unchanged; AGP 9 requires the separate app module anyway.
- The flavors of [0011](0011-play-and-fdroid-flavors.md) need an application
  module, since the KMP library plugin has none.
- A contributor working on the server or the web app needs no JDK, and their
  checks don't get slower; a Gradle build of minutes stays out of
  `pnpm test`.
- The wrapper, the catalog and the daemon criteria pin the toolchain as
  `pnpm-lock.yaml` pins the JavaScript side.

## Alternatives rejected

- **A separate repository for the app:** loses the one commit that changes
  the API, its OpenAPI file and the client together.
- **`build` and `test` scripts in `apps/mobile/package.json`:** `pnpm build`
  and `pnpm -r` runs would then fail on every machine without a JDK.
- **Gradle at the repository's root:** spreads Gradle files over a
  JavaScript monorepo for one app.
- **One module with an Android target and the app in it:** not possible with
  AGP 9.
- **detekt now:** only alphas support current Kotlin.
