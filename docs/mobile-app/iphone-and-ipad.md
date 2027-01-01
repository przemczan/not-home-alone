# NotHomeAlone on an iPhone and an iPad

What the iOS app can do, how far that is proven, how to put it on your own
iPhone or iPad from a Mac, and what is left before others can install it.
The app isn't released: the only way to get it is to build it. How it is made
is in [0033](decisions/0033-ios-app.md).

- [What was proven in the Simulator](#what-was-proven-in-the-simulator)
- [What the app doesn't do on iOS](#what-the-app-doesnt-do-on-ios)
- [What still needs a real device](#what-still-needs-a-real-device)
- [Install it from a Mac with a free Apple ID](#install-it-from-a-mac-with-a-free-apple-id)
- [What to try there](#what-to-try-there)
- [Before TestFlight and the App Store](#before-testflight-and-the-app-store)

## What was proven in the Simulator

UI tests use the app in an iPhone 17 Simulator on iOS 26.5, against a real
server with a demo family. Each run keeps its screenshots for 14 days. These
parts have passed:

- signing in through the browser sheet, live updates, the shopping list
  offline, and signing out ([0039](decisions/0039-sign-in-and-live-updates-on-ios.md))
- photos, sharing, saving to the Files app and a document's PDF
  ([0040](decisions/0040-files-photos-and-sharing-on-ios.md))
- the look, swiping back, the keyboard, large text and a hidden secret
  ([0037](decisions/0037-the-look-and-habits-of-ios.md))
- every module as a member, in the light and dark themes: Today, Shopping,
  Notes, Tasks, Rewards, Calendar, Chat, Documents, Location, Notifications,
  Profile, Settings, About with the licences, and Members
  ([run](https://github.com/przemczan/not-home-alone/actions/runs/52174309664))
- the admin's screens in both themes: Members and their permissions, the
  family's settings, Backups and server updates, after signing in with a code
  from an authenticator app. "More on the web" opens the phone's browser
  ([run](https://github.com/przemczan/not-home-alone/actions/runs/52174309750))
- the family's map: trying again after it failed, a member and their history, a
  place in Apple Maps, another member's check-in in chat, and the form for one's
  own ([0041](decisions/0041-family-map-on-ios.md))
- sharing this phone's location with the app open, in the background, with no
  server, after the app was ended, after a rest, and paused
  ([0038](decisions/0038-sharing-this-phones-location-on-ios.md))

The first three, the map and the location last passed together in
[one run](https://github.com/przemczan/not-home-alone/actions/runs/52171575798) on 2026-12-27. No test sends a check-in from
the iPhone.

The app lock ([0043](decisions/0043-app-lock.md)) has a UI test too,
`UnlockingTheAppTests`. It switches the lock on, tries a face that doesn't match
and one that does, comes back to an open sheet of iOS's own, and keeps a
screenshot of the app switcher. It last passed in
[a run](https://github.com/przemczan/not-home-alone/actions/runs/53152037070) on 2027-01-01.

## What the app doesn't do on iOS

- **Push notifications.** Settings › Notifications says "Not available on iOS
  yet". With the app open, the list of notifications and live updates work.
- **Passkeys in the app itself.** Sign-in, a passkey or Google among its ways,
  happens on the server's own page in the browser sheet.
- **Updating itself.** iOS lets no app install apps. A newer version is built
  again in Xcode, and About says so.
- **Taking a share from another app into chat**, and uploading while the app is
  closed ([0040](decisions/0040-files-photos-and-sharing-on-ios.md#known-limits)).
- **"Locate now"** for an iPhone, and a fresh position while it rests
  ([0038](decisions/0038-sharing-this-phones-location-on-ios.md#limits)).
- **An iPad layout.** The app is made for the iPhone, so an iPad shows it at an
  iPhone's size.

## What still needs a real device

The Simulator can't tell:

- whether the app installs and starts on a device, and how it looks and turns
  on an iPad
- the camera: a photo, a video with sound, and a HEIC photo from the device
- VoiceOver ([what to try](decisions/0037-the-look-and-habits-of-ios.md#to-try-with-voiceover-on-a-real-iphone))
- location in daily life: battery use, following real movement, waking after a
  rest and after a restart
  ([0038](decisions/0038-sharing-this-phones-location-on-ios.md#limits))
- the app lock with a real sensor: the Simulator only imitates one, and never
  asked whether the app may use Face ID. So that question, Touch ID, the passcode
  after a face that fails, and how fast the cover hides the app
  ([what to try](#the-app-lock))
- a passkey, or an account from another provider, in the browser sheet
- a server reached from outside the home, and a change of network on the way
- speed and smoothness: the Simulator runs on the Mac's own processor

## Install it from a Mac with a free Apple ID

These steps follow Apple's pages and the project's settings. Nobody has gone
through them on a real device yet, so correct them here when one differs.

### What you need

- **A Mac with Xcode.** The app is built and tested with Xcode 26.4.1, which
  needs macOS Tahoe 26.2 or newer.
- **An iPhone or iPad on iOS or iPadOS 16 or newer**, and a cable. Xcode 26.4.1
  supports devices up to version 26.4, and 26.5 or 26.6 up to version 26.5
  ([Apple's table](https://developer.apple.com/support/xcode/)). A device on
  version 27 needs Xcode 27, which Kotlin 2.4.20 isn't tested with: the build
  may work with a warning, or fail until the project's Kotlin is raised.
- **JDK 21 and Git** on the Mac.
- **An Apple ID.** The free one is enough.
- **Your family's server** on an `https` address with a certificate the device
  trusts. The app accepts no `http` address.

### Steps

1. Get the source code and open the project:

   ```sh
   git clone https://github.com/przemczan/not-home-alone.git
   cd not-home-alone
   open apps/mobile/iosApp/NotHomeAlone.xcodeproj
   ```

   Until the iOS app is on `main`, run
   `git switch initiative/ios-app-for-nothomealone` before `open`.

2. In Xcode's settings, under accounts, add your Apple ID. Xcode lists it as a
   **Personal Team**.
3. Select the **NotHomeAlone** project, its **NotHomeAlone** target, then
   **Signing & Capabilities**. Keep **Automatically manage signing** on and
   choose your Personal Team.
4. If Xcode says the bundle identifier isn't available, another team has it.
   Create `apps/mobile/iosApp/Configuration/Local.xcconfig`, which Git ignores,
   with an ending of your own:

   ```
   BUNDLE_ID_SUFFIX[config=Debug] = .debug.yourname
   ```

5. Connect the device with the cable, unlock it and trust the Mac when it asks.
6. Turn on **Developer Mode** on the device: **Settings › Privacy & Security ›
   Developer Mode**. The switch shows only once the device was connected to
   Xcode. The device restarts, and asks once more
   ([Apple's steps](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)).
7. In Xcode's toolbar choose the device, then **Product › Run**. The first
   build takes long: it downloads the Kotlin compiler, about 800 MB.
8. If the device says the developer isn't trusted, open **Settings › General ›
   VPN & Device Management**, tap your Apple ID and trust it, then open the app
   again. Apple describes the step
   [for a company's apps](https://support.apple.com/en-us/118254).
9. In the app, enter your server's address and sign in. If the server is on
   your home network, iOS may ask whether the app may find devices on it: allow
   it, or the app can't reach the server there.

Choosing the team in step 3 changes the project file. Don't commit that. To
keep it out of Git for good, write the team into `Local.xcconfig` instead, as
`DEVELOPMENT_TEAM = <team ID>`.

### Limits of a free Apple ID

From Apple's [Choosing a Membership](https://developer.apple.com/support/compare-memberships/)
and [capability table](https://developer.apple.com/help/account/reference/supported-capabilities-ios/),
read on 2026-12-27:

- **The app stops opening after 7 days.** Run it from Xcode again to renew it.
  Installing over the old one should keep the app's data and sign-in, so don't
  delete it first.
- **3 apps per device**, 3 devices, and 10 App IDs, where devices and App IDs
  expire after 7 days too.
- **No push notifications and no associated domains**, which native passkeys
  need. The app uses neither. Location in the background is allowed.
- **Only for yourself:** no TestFlight, no App Store, no link to share.

## What to try there

On an iPad Air or an iPhone, about half an hour:

1. Sign in, close the app and open it again: you are still signed in.
2. Turn an iPad on its side and back. Is anything cut off or out of reach?
3. Open Today, Shopping, Notes, Tasks, Calendar, Chat, Documents and Location
   once in the light and once in the dark theme.
4. Tick something on the shopping list, with the web app open beside it: both
   change at once.
5. Turn on airplane mode, add an item to the shopping list, and turn it off
   again: the item reaches the web app.
6. In a chat, send a photo from the library, one from the camera and a short
   video. Save a photo from the chat.
7. Open a document's PDF and share it to another app.
8. Swipe back from the left edge, also while the keyboard is open.
9. Turn on sharing your location, choose **Always**, and take a walk with the
   app closed. An iPad without mobile data knows its place only roughly, and
   sends it only on Wi-Fi.
10. Turn on VoiceOver and go through
    [its list](decisions/0037-the-look-and-habits-of-ios.md#to-try-with-voiceover-on-a-real-iphone).

### The app lock

About ten minutes, on an iPhone with Face ID, and on a device with Touch ID if
there is one:

1. In **Settings › This phone › App lock**, turn on **Ask to unlock the app**.
   iOS asks whether the app may use Face ID, in the phone's language. Allow it,
   and choose **At once**.
2. Close the app and open it again. It opens with your face or finger, with no
   other tap.
3. Do it again with your face covered, or with another finger. The app stays
   locked, and iOS offers the passcode. Cancel, go to the home screen and come
   back: it asks again by itself, and the passcode opens it.
4. Open the app switcher from the app, slowly and quickly. It shows only the
   app's mark, never the family's screens, not even for a moment.
5. Pull down Control Centre and close it: the app doesn't ask.
6. Take a photo for a chat with the camera: the app doesn't ask afterwards.
7. Start a new event, open the time wheels, go to the home screen and come back.
   The lock covers the wheels, and they are still there once it opens.
8. With VoiceOver on and the app locked, swipe through the screen: it reads only
   the lock screen.
9. In the phone's settings, turn Face ID off for the app: it then asks for the
   passcode.
10. Lock the app while it shares your location and walk a little: the family
    still sees you move.
11. Turn off the phone's passcode: the app stays locked and says why. Set the
    passcode again.

Write what you find in a Task, with the device and its iOS version.

## Before TestFlight and the App Store

Nothing here is started.

- **The Apple Developer Program**, a paid yearly membership. TestFlight, the App
  Store, push and native passkeys all need it.
- **Push:** the relay between the families' servers and Apple's push service,
  its host, and an extension in the app that decrypts what arrives. The design
  is in [notifications 0008](../notifications/decisions/0008-mobile-app-push.md).
- **Native passkeys:** the server names the app in an
  `apple-app-site-association` file, as it does for Android in
  `assetlinks.json` ([0025](decisions/0025-native-passkeys-on-android.md)). An
  iOS app must name the domains it trusts when it is built, and every family
  has a domain of its own, so this needs a decision first. Until then the
  browser sheet does it.
- **Releases:** signing and uploading in the workflow, and the app's version
  raised with Android's. Today it is written by hand in `App.xcconfig`.
- **A newer Xcode and Kotlin:** from April 2027 Apple takes only apps built with
  the iOS 27 SDK
  ([Apple's notice](https://developer.apple.com/news/?id=k1mtkt1k)),
  so with Xcode 27.
- **Apple's review:** a privacy manifest for the app and its libraries, the
  store's privacy answers, a reason for location in the background, screenshots,
  and a [demo server](../guides/demo-mode.md) for the reviewers. Read the
  [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
  on sign-in and on deleting an account before the first upload.
- **A try on real devices**, with everything under
  [What still needs a real device](#what-still-needs-a-real-device).
- **An iPad layout**, if the App Store page is to offer the app for iPads.
