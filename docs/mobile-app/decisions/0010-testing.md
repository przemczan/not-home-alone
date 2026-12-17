# 0010: Unit, UI and screenshot tests on the JVM, all in `mobile:check`

The app's tests run on the JVM with no emulator: unit tests in `commonTest`,
Compose UI tests on a `jvm()` target, and Roborazzi screenshot tests. All
three run in `mobile:check`; tests on a device are left out of the Project's
checks.

- **Status:** agreed, 2026-12-15, in [Decide the mobile app's foundations](/tasks/784ff341-ee72-498d-b0ae-94b2d78012eb).

## Context

The repo's checks are Vitest and Playwright
([architecture 0011](../../architecture/decisions/0011-checks-and-tooling.md)).
On KMP, kotlin.test, kotlinx-coroutines-test and Turbine run on every target.
`runComposeUiTest` in `commonTest` runs on the desktop JVM and iOS, but on
Android only on a device or emulator. Roborazzi, Paparazzi and Google's
preview screenshot tool all run on the JVM; only Roborazzi also covers desktop
and, experimentally, iOS, and the other two are alpha. Robolectric 4.16 supports SDK 36
([kmp-stack.md](../research/kmp-stack.md#testing)).

## Decision

- **Unit tests:** kotlin.test, kotlinx-coroutines-test and Turbine in
  `commonTest`, for view models, the outbox, the tus client, the socket's
  replay, `ApiProblem` decoding and the token store's contract (a fake per
  platform). HTTP is faked with Ktor's `MockEngine`.
- **UI tests:** `runComposeUiTest` in `jvmTest`, on a `jvm()` target added
  to `shared` for tests only, finding nodes by semantics (role and text), as
  the web's tests find them by role. Not in `commonTest`: it also runs as
  the Android host tests, where a Compose UI test needs a device.
- **Screenshot tests:** Roborazzi on the `jvm()` target
  (`roborazzi-compose-desktop`), for each component of
  [0002](0002-compose-unstyled-components.md) in light and dark, at 360 dp
  wide ([design-system 0003](../../design-system/decisions/0003-mobile-first.md))
  and at the largest system font scale. Reference images are committed in
  `apps/mobile/shared/screenshots/`; a difference fails, and `pnpm
  mobile:screenshots` records new ones. The JVM tests find only the fonts
  of `apps/mobile/shared/src/jvmTest/fonts/` (a pinned Noto Color Emoji)
  and the app's own, never the machine's, so every machine draws the same
  pixels.
- **Generated code checks:** the API client's stale check
  ([0004](0004-generated-api-client.md)), Koin's `verify()`
  ([0009](0009-di-and-navigation.md)) and the F-Droid classpath check
  ([0011](0011-play-and-fdroid-flavors.md)).
- **In the Project's checks:** all of the above, in `pnpm mobile:check`
  ([0001](0001-kmp-project-layout.md)). Robolectric pins `@Config(sdk = 36)`
  until it supports 37 ([0008](0008-minimum-android-version.md)).
- **On a device:** a small set of end-to-end flows (sign in, add to the
  shopping list offline, send it on reconnect) in `androidDeviceTest`, run by
  hand or by a later CI job with an emulator; not in `mobile:check`.
- **Against a real server:** a contract test starts the server's test build
  and runs the generated client against it once the app exists; whether it
  joins the Project's checks is the setup Task's call, by its run time.

## Reasons

- JVM tests run in seconds in any run environment with a JDK, with no
  emulator to provision.
- UI tests in `commonTest` carry over to iOS unchanged.
- Roborazzi is the only stable screenshot tool that runs on the JVM, and the
  only one with a path to iOS (experimental today); screenshots catch token and theme regressions that
  semantics-based tests miss.
- Finding nodes by role and text keeps the tests honest about accessibility,
  as on the web.

## Alternatives rejected

- **Compose UI tests on Android only (`androidDeviceTest`):** needs an
  emulator in every check run.
- **Paparazzi or Google's preview screenshot tool:** both alpha, and neither
  covers iOS.
- **No screenshot tests:** the phone's look would only be checked by eye.
- **Emulator tests in every check run:** minutes of start-up and flaky in a
  container, for flows the JVM tests already cover piece by piece.
