# 0039: Sign-in, secure storage and live updates on iOS

The iPhone app signs in through the system's browser sheet and keeps the
session's token in the Keychain. UI tests prove it in the Simulator, against a
NotHomeAlone server started in the same run.

- **Status:** amended in [Joining from an invitation opens the mobile app with the server address filled in](/tasks/dcc7d069-3240-4007-a108-a21c9dc5914e), 2027-01-01: the scheme is registered, for the link that fills the server's address in. Agreed, 2026-12-24, in [Sign-in, secure storage and live updates on iOS](/tasks/d43868eb-5076-4506-8e00-7805ef844289).

## Context

[0033](0033-ios-app.md) left stand-ins on iOS for the token's storage, the
browser, the network, the foreground and the system's language. The shared code
already holds the rules: sign-in in the browser with a one-time code back
([0016](0016-sign-in-from-the-server-address.md)) on the app's own scheme
([0023](0023-sign-in-link-on-the-apps-own-scheme.md)), one socket with a bearer
header ([0005](0005-live-updates-and-uploads.md)), and what is stored and
cleared ([0006](0006-secure-storage-cache-offline.md)).

## Decision

- **Sign-in** opens in `ASWebAuthenticationSession`, which hands the return
  link straight to the app, so it needs no scheme in `Info.plist`. The scheme
  is registered there for the server address link
  ([0016](0016-sign-in-from-the-server-address.md)), which Safari opens.
  The sheet isn't ephemeral: it shares Safari's cookies, as the Custom Tab
  shares the browser's. Passkeys work in it as in Safari, so the app offers
  none of its own, even when the server trusts its passkeys
  ([0025](0025-native-passkeys-on-android.md)).
- **Other web pages** open in the phone's browser, not in
  `SFSafariViewController`, whose cookies are its own.
- **The token** is a Keychain password, `AfterFirstUnlockThisDeviceOnly`. The
  Keychain outlives the app, so `AuthRepository.restore` clears a token that
  has no server beside it, as after a new install.
- **No `URLCache`:** the HTTP client keeps no answer on disk, where a sign-out
  wouldn't clear it.
- **Live updates** use the same socket as Android: iOS sends the hand-set
  `Authorization` header when it opens, so
  [0005](0005-live-updates-and-uploads.md) holds as it is.
- **Network** comes from Network's path monitor, **foreground** from UIKit's
  notifications.
- **Language:** iOS's setting for the app is `AppleLanguages` in its defaults,
  the same key the app writes to show the profile's language. So the app keeps
  the language it wrote last, and takes another one found at start as a choice
  made in Settings.

### The proof

`iosApp/UITests` is one journey through the built app, run by the workflow
`ios-app.yml` and by hand
([README](../../../apps/mobile/README.md#the-iphone-app)). Later Tasks add their
tests to it.

- **`test-in-simulator.sh`** makes a Simulator, trusts a certificate authority
  made for the run, starts the server, runs the tests, and keeps the
  screenshots and logs.
- **`scripts/ios-family-server.ts`** is the built server with a small family,
  behind an HTTPS proxy. Its control port plays the rest of the family and the
  network: it adds an item, cuts the connection, and says which sockets were
  asked for and whether the token came in their header.
- **`FamilyServer.swift`** calls that port, and **`AppRobot.swift`** finds,
  taps and types by what the member reads on the screen.
- **The build is signed to run locally** (`CODE_SIGN_IDENTITY=-`), which needs
  no certificate: the Keychain refuses an app with no signature.

The whole journey, sign-out included, first passed on 2026-12-25 on GitHub's
`macos-15` image, with Xcode 26.3 and an iPhone 17 Simulator on iOS 26.2. It
passed the same day on `macos-26` with Xcode 26.4.1, which
[0033](0033-ios-app.md) sets for the workflow, and iOS 26.5.

## Reasons

- The sheet is Apple's way to sign in on the web: it asks the member first,
  and no other app can take the return link.
- Shared cookies mean a page of the server opened from the app finds the
  member signed in, as on Android.
- A real server in the run tests what a stub can't: the certificate, the
  browser's sign-in pages, and the socket's header as it reaches the server.

## Alternatives rejected

- **An ephemeral sheet:** the member would sign in again on every page the app
  opens.
- **Universal Links:** they need a paid membership and a domain, and every
  family has its own server.
- **A mocked server:** it can't answer whether iOS sends the header.
- **Plain HTTP to the server in the tests:** the app speaks https only, and an
  exception for the tests would ship in the app.
