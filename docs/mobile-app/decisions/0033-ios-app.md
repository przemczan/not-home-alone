# 0033: The iPhone app: an Xcode project over `shared`, iOS 16, built on GitHub's Macs

`shared` and `api-client` compile for the iPhone and its Simulator, a small
Xcode project in `apps/mobile/iosApp` shows them, and a GitHub workflow on a
macOS runner builds the app and starts it in the Simulator.
`mobile:check` compiles the iOS code on Linux.

- **Status:** agreed, 2026-12-24, in [iOS foundation](/tasks/1ab0fc51-a8c4-47ec-811b-8a05c9d9c212).

## Context

[0001](0001-kmp-project-layout.md) left room for iOS: targets, an `iosMain`
source set and an `iosApp` folder. The
[iOS app](/work/initiatives/aed6811b-d645-4749-8516-0cf9ad4c3752) is a proof
that the shared code carries over: nothing is distributed and nothing is paid
for. The Agents and the Project's checks run on Linux, where Xcode doesn't.

- **Versions:** Kotlin 2.4.20 builds for iOS 15 at the lowest, and is tested
  with Xcode up to 26.4. Compose Multiplatform documents iOS 14.
- **Cost:** GitHub's standard runners, macOS among them, are free for public
  repositories, and this repository is public. In a private one a macOS
  minute costs $0.062, about ten times a Linux one (checked 2026-12-24).
- **Linux:** Kotlin/Native compiles iOS code to libraries on Linux, and
  checks it against Apple's APIs. Linking the framework, Swift and the Xcode
  project need a Mac.

## Decision

- **Targets:** `iosArm64` and `iosSimulatorArm64`. No `iosX64`: the Simulator
  runs on Apple silicon only. `shared` makes one static framework, `Shared`.
- **`iosApp/`:** one app target in Swift that starts Koin and shows Compose's
  view controller, and its UI tests
  ([0035](0035-sign-in-and-live-updates-on-ios.md)). Xcode runs Gradle's
  `embedAndSignAppleFrameworkForXcode` before it compiles, so its script
  sandbox is off. Folders are synchronized, so a new Swift file needs no change
  to the project file.
- **iPhone only**, iOS 16.0 and newer (iPhone 8 and later).
- **Identity:** `com.notnullsoft.nothomealone`, `.debug` on debug builds, as
  on Android ([0021](0021-application-id-and-package.md)). `buildFlavor` is
  `ios`. The version is written in `Configuration/App.xcconfig`. A release
  doesn't bump it, as no iOS app is released.
- **The links** the app needs come from `gradle.properties`, written as Kotlin
  by `:shared:generateIosBuildSettings`, as Android has them in `BuildConfig`.
- **Data** is kept in Application Support and left out of the phone's
  backups, as Android's is.
- **`mobile:check` compiles `iosMain` and `commonTest`** for the Simulator.
  The run environment keeps the Kotlin/Native compiler in a volume.
- **The workflow `ios-app.yml`** runs on a push to the Initiative's branch
  that touches the app's iOS side, and by hand once it is on `main`. A newer
  push cancels the older run, and Gradle's home and the Kotlin/Native compiler
  are cached. It keeps the app, the screenshots and the logs for 14 days.
  Xcode is pinned to 26.4.1, and is raised with Kotlin.

### Libraries

Every library in `commonMain` has iOS targets, so none was replaced. Ktor's
engine is Darwin, in the place of OkHttp. MapLibre, Tink, Credential Manager
and the UnifiedPush connector are in `androidMain` only.

### Stand-ins

These compile and do nothing, or say no, until their Task gives them an iOS
side. Secure storage, network and foreground state, the browser sheet and the
system's language have theirs ([0035](0035-sign-in-and-live-updates-on-ios.md)).

| What                                                                                              | Task                                                                                                       |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| File and photo pickers, the camera, photo cropping, uploads, saving, opening and sharing           | [Files, photos, camera and sharing](/tasks/e0535b07-66cc-4e6e-ae7c-53cfb69a1571)                           |
| Date and time pickers, hiding secrets from screenshots, white status bar icons                     | [iOS look and habits](/tasks/5235a164-f9c1-4977-b5b4-28d09af9ee91)                                         |
| The family map (the plain one the tests draw)                                                     | [Family map](/tasks/3d305d68-6d8f-4dcf-b2e0-88066a06924a)                                                  |
| This phone's location, its service and its set-up steps                                           | [Sharing this phone's location](/tasks/5b38601f-b716-45b2-b5c4-507a2e51170a)                               |
| The list of open-source libraries, and asking the keyboard not to learn                            | [Go through every module](/tasks/b4a2e52b-bc80-4596-9d3a-77a4855c614e)                                     |

### Not on iOS

- **Push:** Settings says it isn't available on iOS yet. It needs a relay and
  a paid Apple Developer Program membership.
- **Native passkeys and phone account sign-in:** sign-in goes through the
  browser.
- **The in-app updater** ([0026](0026-in-app-updates-for-the-github-apk.md)):
  iOS lets no app install apps. The update prompt opens the repository.

## Reasons

- One Xcode target over a static framework is the least that starts the app,
  and needs neither CocoaPods nor a Swift package.
- iOS 16 leaves a version of room above Kotlin's minimum and still reaches
  iPhones from 2017, as Android 8 does ([0008](0008-minimum-android-version.md)).
  Older iPhones have the web app.
- Compiling on Linux finds most errors in minutes, without a push. It adds
  about a minute and a half to `mobile:check` when shared code changed, and
  nothing when it didn't.

## Alternatives rejected

- **iOS 15:** adds only the iPhone 6s, 7 and first SE, and is already Kotlin's
  lowest, so the next Kotlin may drop it.
- **iOS 17 or newer:** drops the iPhone 8 and X, for nothing the app needs yet.
- **A project file generated by XcodeGen or Tuist:** one more tool to
  install, for one target.
- **Running the workflow on every branch, or on `main`:** more runs than the
  proof needs. Add `main` once the app is to be kept working there.
- **Compiling `iosArm64` in `mobile:check` as well:** it is the same source,
  for another minute or more.

## Consequences

- A change to `commonMain` must compile for iOS: `java.*` and Android-only
  libraries now fail `mobile:check`, not only review.
- The first check on a machine downloads the Kotlin/Native compiler, about
  800 MB.
- The framework's link, the Swift code, the Xcode project and how the app
  behaves are proven by the workflow only.
