# apps/mobile

NotHomeAlone's Android app and its iPhone app, which isn't released, in Kotlin
Multiplatform and Compose Multiplatform.
It is a Gradle build inside the pnpm monorepo; the decisions behind it are in
[docs/mobile-app](../../docs/mobile-app/README.md).

- `shared/`: the app's code and UI, a KMP library (`com.nothomealone`). Its
  `jvm()` target exists only to run the tests.
- `api-client/`: the API client generated from
  `packages/contracts/openapi.json` (`com.nothomealone.api`). Never edited by
  hand.
- `androidApp/`: the Android app, with the `play` and `fdroid` flavors
  (application ID `com.notnullsoft.nothomealone`, `.debug` on debug builds).
- `iosApp/`: the iPhone app's Xcode project
  ([0033](../../docs/mobile-app/decisions/0033-ios-app.md)).
- `scripts/`: `gradle.ts`, which finds a JDK and runs the Gradle wrapper,
  `fix-openapi.ts`, which prepares the OpenAPI file for the generator, and
  `ios-family-server.ts`, the server the iPhone app's UI tests use, which
  `ios-demo-family.ts` fills with a family through `ios-family-api.ts`.

## What the environment needs

- **JDK 21.** `scripts/gradle.ts` looks at `JAVA_HOME`, then `PATH`, then
  `/usr/lib/jvm/*`, and stops with a message naming JDK 21 when it finds
  none. Gradle's daemon and toolchain are pinned to 21.
- **Android SDK** with `platforms;android-37.2` and `build-tools;37.0.0`,
  found through `ANDROID_HOME` (or `sdk.dir` in a git-ignored
  `local.properties`).
- **Node 24 and pnpm**, as for the rest of the monorepo: the API client's
  fix-up and the translations run in Node.

The Project's run environment (`.devcontainer/`) has all of these, and keeps
the Gradle user home (`/root/.gradle`) and the Kotlin/Native compiler
(`/root/.konan`) between runs. The web's checks
(`pnpm lint`, `typecheck`, `format:check`, `build`, `test`) need no JDK.

## Commands

Run them from the repository's root.

| Command                    | What it does                                                                                                                                        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm mobile:build`        | Builds the debug APKs of both flavors, in `androidApp/build/outputs/apk/`.                                                                          |
| `pnpm mobile:check`        | ktlint, every test (unit, Compose UI, Koin `verify()`, screenshots), the iOS compile, the API client's stale check and the F-Droid classpath check. |
| `pnpm mobile:screenshots`  | Records the screenshot tests' reference images in `shared/screenshots/`. Commit them.                                                               |
| `pnpm mobile:api`          | Regenerates `api-client/` from `packages/contracts/openapi.json`. Commit the result.                                                                |
| `pnpm translations:mobile` | Writes `shared/src/commonMain/composeResources/values*/strings.xml` from `packages/translations`. Commit them.                                      |

Inside `apps/mobile`, `./gradlew <task>` works too, with a JDK 21 on hand.

The app is released with the server by the **Release** workflow, run by
hand. It works out the app's version from its Conventional Commits, writes it
into `androidApp/build.gradle.kts` with the store changelogs on a release
commit tagged `mobile-v<version>`, which never lands on `main`. So the
literals on `main`, and a local build's `versionName`, lag behind the
released app. The rest is in
[docs/mobile-app/releasing.md](../../docs/mobile-app/releasing.md).

## The iPhone app

`pnpm mobile:check` compiles the iOS code on Linux too, so most errors show
without a Mac. The rest is built by the **iOS app** workflow
(`.github/workflows/ios-app.yml`), which starts the app in the Simulator, runs
its UI tests against a server started in the same run, and keeps the app, the
screenshots and the logs as the run's artifact. Started by hand with
`-f only_test=UnlockingTheAppTests`, it runs that class alone.

On a Mac with Xcode 26.4 and JDK 21, open `iosApp/NotHomeAlone.xcodeproj` and
run it on an iPhone Simulator; Xcode runs Gradle for the shared code. For a
real iPhone or iPad, follow
[iphone-and-ipad.md](../../docs/mobile-app/iphone-and-ipad.md#install-it-from-a-mac-with-a-free-apple-id).

To run the UI tests on a Mac, from the repository's root and after
`pnpm install`, `pnpm build` and `pnpm map-assets`:

```sh
(cd apps/mobile/iosApp && xcodebuild build-for-testing \
  -project NotHomeAlone.xcodeproj -scheme NotHomeAlone -configuration Debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/derived-data CODE_SIGN_IDENTITY=-)
apps/mobile/iosApp/test-in-simulator.sh \
  apps/mobile/iosApp/build/derived-data apps/mobile/iosApp/build/run
```

The script makes a Simulator and a server of its own and removes both. How the
tests are set up, and how to add one, is in
[0039](../../docs/mobile-app/decisions/0039-sign-in-and-live-updates-on-ios.md#the-proof).

What the iPhone app leaves out, and what is proven, is in
[iphone-and-ipad.md](../../docs/mobile-app/iphone-and-ipad.md).

## Generated files

Three kinds of committed files are generated, and a check fails when one is
stale:

- **The API client** (`api-client/src/`): after a change to the OpenAPI
  file, run `pnpm mobile:api`. `checkApiClient`, in `mobile:check`,
  regenerates it into `build/` and fails on any difference.
- **String resources**: after a change to the translations, run
  `pnpm translations:mobile`. A test in `pnpm test` fails when they drift.
- **Screenshot references**: after a change to how a screen looks, run
  `pnpm mobile:screenshots` and review the images. `mobile:check` fails on a
  difference.

## Debug key and the sign-in link

`androidApp/debug.keystore` is committed on purpose: the debug build type
signs with it, so every developer's debug build has the same fingerprint,
which phone Google account sign-in registers with Google
([google-sign-in/README.md](google-sign-in/README.md)). It is public and signs
debug builds only.

The sign-in code returns on `com.notnullsoft.nothomealone:/app-sign-in`, the
app's own scheme, so it needs no web domain and nothing published for it
([0023](../../docs/mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md)).
To check it on a phone, enter a server's address, sign in in the browser, and
see the browser hand the code back to the app.

## Flavors

`play` and `fdroid` build the same app. The F-Droid build must not contain
Google's non-free libraries: `checkFdroidClasspath`, in `mobile:check`,
fails when its runtime classpath holds one, so a Google library goes in
`playImplementation` only ([0011](../../docs/mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
