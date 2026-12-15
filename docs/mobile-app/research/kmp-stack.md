# Kotlin Multiplatform stack for the mobile app

Current versions and options for a native Android app in Kotlin Multiplatform
and Compose Multiplatform, built so iOS can be added later without rework.
Facts and trade-offs to inform the mobile app's ADRs, not decisions.

Checked 2026-12-15, by web search only (release pages, Maven Central and the
Gradle Plugin Portal as search results show them, not opened directly). Where
sources disagreed or only a third-party page had the number, it says so.

## Versions checked

| Tool | Current stable | Notes |
| --- | --- | --- |
| Kotlin | 2.5.0 (2026-12-02) | 2.4.21 (2026-10-08) is the last 2.4.x; 2.4 is supported to 2027-12-03 |
| Compose Multiplatform | 1.12.x (1.12.0, Aug 2026; 1.12.2 seen) | 1.13.0-beta01 is out as EAP |
| Android Gradle Plugin | 9.5.x (9.5.3 latest patch seen) | 9.5 dated Oct 2026; max API 37; needs Gradle 9.6.0+ |
| Gradle | 9.9.4 | 9.9.0 was 2026-11-06; 9.9.4 fixes two security issues |
| JDK for the toolchain | 21 (17 is the floor) | see [JDK](#jdk) |
| Ktor | 3.6.2 | 3.6.0 announced Sept 2026; 3.6.2 only seen on Maven Central |
| kotlinx.serialization | 1.11.0 (Apr 2026) | Maven Central's metadata shows 1.13.0 (Nov 2026), per [openapi-kotlin-clients.md](openapi-kotlin-clients.md); release notes not seen |
| kotlinx.coroutines | 1.11.0 | release date not found |

- **Kotlin 2.5.0 is two weeks old.** Compiler plugins (Koin, Metro, detekt)
  support at most 2.4.20, so 2.4.21 is the safer start.
- **AGP dates conflict** across pages; 9.5 is the newest line all agree on.

### JDK

- AGP 9 and the Gradle 9 daemon need JDK 17+. Gradle 9.6 deprecates a daemon
  below 21 and Gradle 10 will require 21 (Gradle blog). Robolectric 4.16 needs
  21 for SDK 36. So **JDK 21** is the practical choice now.

## Project layout

- The current recommended structure (kotlinlang.org "recommended structure"
  and the AGP 9 migration guide):
  - `shared/`: a KMP module with `commonMain`, `androidMain`, later `iosMain`.
    With Compose Multiplatform the UI lives here too, in `commonMain`.
  - `androidApp/`: the Android application, a plain `com.android.application`
    module that depends on `shared`.
  - `iosApp/`: an Xcode project, added when iOS is.
- **AGP 9 changes for KMP** (current since AGP 9.0, Jan 2026):
  - `kotlin("multiplatform")` with `com.android.library` or
    `com.android.application` in one module no longer works; a KMP module
    uses `com.android.kotlin.multiplatform.library`.
  - The app must be its own module (`androidApp`). AGP 9 has built-in
    Kotlin, so it drops `org.jetbrains.kotlin.android`.
  - The KMP library plugin has no build variants or flavors; the workaround
    is a separate `com.android.library` module used from `androidMain`.
- **Adding iOS later without rework:**
  - Add `iosArm64()` and `iosSimulatorArm64()` targets to `shared` and an
    `iosMain` source set; `commonMain` code is unchanged.
  - Anything platform-specific (secure storage, file picker, push) sits behind
    `expect`/`actual` declarations or a small interface injected per platform,
    so iOS adds an `actual` instead of changing callers.
  - Compose Multiplatform for iOS has been stable since 1.8.0 (May 2025).
  - Rule for now: keep `android.*` and `java.*` imports out of `commonMain`.
    Every library below that goes in `commonMain` must list iOS targets.

## Gradle in a pnpm monorepo

- Put the Gradle build in `apps/mobile/` with its own `settings.gradle.kts`,
  `gradlew`, `gradlew.bat` and `gradle/wrapper/` committed, so the wrapper
  pins the Gradle version like `packageManager` pins pnpm.
- `gradle/libs.versions.toml` (version catalog) holds every version and
  plugin in one file; Renovate already understands it.
- pnpm does not drive Gradle by itself. A `package.json` in `apps/mobile`
  with scripts that call `./gradlew` lets `pnpm -r` run lint and test. The
  closest documented example found is Nx's "Android and Nx" guide, which runs
  the wrapper from an app folder beside JS apps; no pnpm-plus-Gradle example
  repository was found.
- **JDK toolchains:** `org.gradle.toolchains.foojay-resolver-convention`
  1.0.0 (0.x breaks on Gradle 9) lets Gradle download a JDK; daemon JVM
  criteria (`gradle/gradle-daemon-jvm.properties`, from `updateDaemonJvm`,
  Gradle 8.13+) pin and provision the daemon's JDK; `jvmToolchain(21)` pins
  the compile JDK.
- **On a machine without a JDK:** the toolchains and the daemon can be
  downloaded, but the `gradlew` launcher still needs some JVM on `PATH` or
  `JAVA_HOME` to start. Gradle's docs conflict on the launcher's minimum
  (8 in one place, 17 in another). CI and the dev container should install
  JDK 21; a contributor who never builds the app needs nothing.

## Lint

| Tool | Version | Status |
| --- | --- | --- |
| ktlint | 1.8.0 (Nov 2025) | stable; no newer release found |
| kotlinter (`org.jmailen.kotlinter`) | 5.4.2 (Feb 2026) | Gradle plugin wrapping ktlint |
| ktlint-gradle (`org.jlleitschuh.gradle.ktlint`) | 14.0.1 seen | still published |
| detekt | 2.0.0-alpha.5/6 (Jun 2026) | no stable 2.0; no ETA |

- ktlint reads `.editorconfig`; either Gradle plugin works.
- detekt 1.23.x blocks Kotlin 2.3+ upgrades (Kotlin Slack); 2.0.0-alpha.4
  added Kotlin 2.4.0, nothing for 2.5; the plugin ID is now `dev.detekt`.
- Lean: ktlint via kotlinter now; detekt 2.x once stable.

## Navigation

| Option | Status | Fit |
| --- | --- | --- |
| Navigation Compose (`org.jetbrains.androidx.navigation`) | stable; docs show 2.9.2, AndroidX is at 2.9.8 | type-safe `@Serializable` routes; no deep links in CMP |
| Navigation 3 | AndroidX 1.0 stable Nov 2025, 1.2.x now; on CMP since 1.10 | back stack is plain state you own; multiplatform status "supported", stable label not confirmed |
| Decompose | 3.4.0 stable; 3.6.0-beta02 seen | one maintainer; logic outside Compose; more boilerplate |
| Voyager | last release seen 1.1.0-beta03 (Oct 2024) | no 2026 activity found; one maintainer |

- Google and JetBrains maintain both Navigation libraries; Google invests in
  Navigation 3. Voyager's 2026 maintenance is unconfirmed; avoid it.
- Lean: Navigation 3 if its multiplatform artifact is stable at ADR time,
  else Navigation Compose with type-safe routes.

## Dependency injection

| Option | Version | KMP | Kind |
| --- | --- | --- | --- |
| Koin | 4.2.2 stable; 4.3.0-Beta1 | yes | runtime service locator |
| Koin Compiler Plugin | 1.2.1 (verified on Kotlin 2.3.20–2.4.20) | yes | compile-time checks for annotations; replaces the deprecated KSP processor |
| kotlin-inject (+ anvil) | no 2026 release found | yes | compile time, KSP |
| Metro | 1.2.1 (Jun 2026); 1.4.0 artifacts seen | JVM, JS, Wasm, Native | compile time, Kotlin compiler plugin |

- **Koin:** simplest, most documented, Compose and ViewModel helpers. Errors
  show at runtime unless the compiler plugin is used.
- **kotlin-inject:** compile-time safe, but no 2026 activity found; Amazon's
  App Platform now recommends Metro over kotlin-inject-anvil.
- **Metro:** compile-time safe, fast, past 1.0; mostly one maintainer (Zac
  Sweers) and ties us to Kotlin compiler-plugin compatibility on each upgrade.
- Lean: Koin for a small app; Metro if compile-time safety matters more.

## Local storage

| Option | Version | iOS | Notes |
| --- | --- | --- | --- |
| Room 3.0 (`androidx.room3`) | 3.0.3 (Sept 2026) | yes | stable since 2026-07-01; KMP-first; new package; KSP |
| Room 2.8 | 2.8.4+ | yes | now in maintenance mode |
| SQLDelight | 2.4.1 (Oct 2026, aggregator dates) | yes | SQL first, generates Kotlin |
| DataStore | 1.2.1 stable; 1.3.0 (Oct 2026) per klibs.io | yes | small settings |

- Room 3 is Google's KMP database now; SQLDelight suits a team that likes
  writing SQL (the server is SQLite with Drizzle).
- DataStore (Preferences) for small settings like the server URL and theme.
  A `datastore-tink` package exists for encrypted DataStore (reference page
  found; version not confirmed).

## Secure storage

- `EncryptedSharedPreferences` (`androidx.security:security-crypto`) is
  **deprecated** since 1.1.0 (alpha07). Its docs point to plain
  `SharedPreferences` plus `KeyGenerator` with `AndroidKeyStore`.
- Common replacement: a non-exportable AES key in Android Keystore wrapping
  the data, stored in DataStore, often with Tink (`tink-android`, fully
  supported from API 24; newest version seen 1.24.0, not confirmed).
- StrongBox (API 28+, hardware-dependent) can hold the key; fall back on
  `StrongBoxUnavailableException`.
- **KMP libraries:**
  - KSafe (ioannisa), 3.0.0: AES-256-GCM, Keystore/StrongBox on Android,
    Keychain/Secure Enclave on iOS. Community sources only; one maintainer.
  - multiplatform-settings 1.3.0: plain key-value; `KeychainSettings` on
    Apple is still experimental; no encryption on Android by itself.
- iOS later: Keychain behind the same `expect`/`actual` interface.
- Lean: a small own `SecureStore` interface in `commonMain`; Android `actual`
  with Keystore + DataStore (Tink); evaluate KSafe as the implementation.

## Testing

| Tool | Version | Runs where |
| --- | --- | --- |
| kotlin.test | with Kotlin | every target |
| kotlinx-coroutines-test | 1.11.0 | every target |
| Turbine | 1.1.0 seen; newer not confirmed | every target |
| Compose UI tests (`runComposeUiTest`, v2 API) | CMP `ui-test` 1.11.0+ | desktop JVM, iOS; Android needs a device |
| Robolectric | 4.16.1 | JVM; supports SDK 36; dropped API 21–22 |
| Roborazzi | 1.30.x seen | JVM (Robolectric), Compose Desktop, iOS (experimental) |
| Paparazzi | 2.0.0-alpha05 | JVM (layoutlib); alpha05 supports the KMP library plugin |
| Compose Preview Screenshot Testing | 0.0.1-alpha16 | JVM; moving into AGP test suites (AGP 9.5) |

- `runComposeUiTest` in `commonTest` is still experimental; the v2 API uses
  `StandardTestDispatcher` by default (CMP 1.11). It runs on desktop JVM and
  iOS; on Android only on a device or emulator (`androidDeviceTest`), not as
  a local JVM test. A `jvm()` target in `shared` runs common UI tests in CI
  without an emulator.
- **Screenshot tests without an emulator:** Roborazzi (Robolectric),
  Paparazzi and Google's tool all run on the JVM. Roborazzi is the only one
  that also covers Compose Desktop and iOS. Google's tool and Paparazzi 2.0
  are still alpha.
- Lean: kotlin.test + coroutines-test + Turbine in `commonTest`; UI tests on
  a `jvm()` target; Roborazzi for screenshots.

## Image loading

- Coil 3 is KMP; `coil-network-ktor3` fetches chat images through our Ktor
  client and its auth header. 3.6.3 seen on klibs.io, not confirmed.

## What this means for NotHomeAlone

- **Layout:** `apps/mobile/` with `shared/` and `androidApp/`, `iosApp/`
  later; wrapper, version catalog, foojay 1.0.0, daemon JVM at JDK 21.
- **Start on:** Kotlin 2.4.21, CMP 1.12.x, AGP 9.5.x, Gradle 9.9.x, Ktor 3.6.x.
- **Lint:** ktlint via kotlinter. **Navigation:** Navigation 3 if stable on
  CMP, else Navigation Compose. **DI:** Koin with its compiler plugin.
- **Storage:** Room 3, DataStore, our own `SecureStore` on Keystore.
- **Testing:** common tests, a `jvm()` target for UI tests, Roborazzi.
- **Not confirmed:** Turbine's, Coil's and Tink's versions, Voyager's
  maintenance, Navigation 3's multiplatform stable label, the Gradle
  launcher's minimum JVM.
