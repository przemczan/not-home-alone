# 0023: The sign-in link is on the app's own scheme

The sign-in code returns to the app on the private-use link
`com.notnullsoft.nothomealone:/app-sign-in`, which needs no web domain.
Replaces [0022](0022-sign-in-link-on-the-publishers-domain.md).

- **Status:** agreed, 2026-12-16, by the user.

## Context

Sign-in runs in the system browser and ends with a redirect carrying a
one-time code ([0016](0016-sign-in-from-the-server-address.md),
[accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)).
The app must be the one that receives it.

[0022](0022-sign-in-link-on-the-publishers-domain.md) returned the code on an
https App Link on the publisher's domain. Android opens such a link in the app
only once the domain serves an `assetlinks.json` naming the app. It never
did, so after signing in on their own server, members were left in the
browser on notnullsoft.pl. Families run their own servers and expect sign-in
to need nothing from the publisher's website.

## Decision

- **The link:** `com.notnullsoft.nothomealone:/app-sign-in`, a private-use
  URI scheme as RFC 8252 §7.1 describes it: the scheme is the application ID
  ([0021](0021-application-id-and-package.md)), a domain name in reverse
  order, with one slash and no host. It names the app, and no network request
  goes to that domain.
- **The intent filter:** on `MainActivity`, with `VIEW`, `BROWSABLE` and
  `DEFAULT` and only the scheme, and no `android:autoVerify`. Android ignores
  path attributes on a filter without a host, so `AppSignIn.isReturn` checks
  the path and the scheme of every link the app is opened with.
  `MainActivity` stays `singleTask`: the Custom Tab sits on top of it in the
  app's task, so the link closes the tab and reaches the same activity
  through `onNewIntent`, with the pending sign-in it saved.
- **Another link on the scheme:** `/server-address` fills the server's address
  in ([0016](0016-sign-in-from-the-server-address.md)). The same filter takes it,
  and `ServerAddressLinks` checks its path.
- **One source:** `appSignInRedirectUris` in
  `packages/contracts/src/app-sign-in.ts`, matched exactly by the server. In
  the app, `nha.appSignInRedirectUri` in `apps/mobile/gradle.properties` feeds
  the manifest placeholder `appSignInScheme` and the `APP_SIGN_IN_REDIRECT_URI`
  build constant the app sends as `redirect_uri`. The debug build uses the
  same link.
- **An agreement test:** `packages/contracts/src/app-sign-in-link.test.ts`
  fails when the Gradle property is not in `appSignInRedirectUris`, when its
  scheme is not the application ID, when the manifest names the scheme
  instead of the placeholder, or when it has a web link or `autoVerify`.
- **No `assetlinks.json`:** `apps/mobile/app-links/` is removed, and nothing
  is published on notnullsoft.pl for sign-in.
- **The shared debug key stays:** phone Google account sign-in registers the
  debug build's fingerprint with Google
  ([google-sign-in README](../../../apps/mobile/google-sign-in/README.md)).

## Reasons

- Android opens an app for its own scheme with no domain verification, so
  sign-in works with any family's server and no website of the publisher's.
- PKCE with `S256` is required
  ([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)).
  An app that registers the same scheme and catches the redirect gets a code
  it can't swap: the swap needs the verifier, which never leaves the app
  (RFC 8252 §8.1). The code also lasts 60 seconds and works once, and `state`
  ties the return to the sign-in the app started.
- A reverse-domain scheme is what RFC 8252 asks of native apps, and using the
  application ID keeps it unique to this app.

## Alternatives rejected

- **Keep the App Link on the publisher's domain (0022):** it works only while
  notnullsoft.pl serves a correct `assetlinks.json` for every signing key,
  which ties every family's sign-in to the publisher's website.
- **An App Link on the family's own server:** the manifest names its hosts at
  build time, and every family has its own.
- **A loopback redirect (`http://127.0.0.1:<port>`):** the app would have to
  run a local HTTP server while the browser is open, which Android can stop
  in the background.
- **A short scheme such as `nothomealone://sign-in`:** RFC 8252 asks for a
  reverse-domain scheme, as a short one is more likely to clash with another
  app's.

## Consequences

- Sign-in no longer depends on anything outside the family's server and the
  phone.
- Another app can register the same scheme. Android then asks the member which
  app to open the link with, and only this app holds the verifier.
- The debug build (`com.notnullsoft.nothomealone.debug`) claims the same
  scheme, so on a phone with both builds Android asks which one opens the
  link. Only the build that started the sign-in holds its pending sign-in;
  the other ignores the link, and the member starts again.
- The end-to-end test reads the link from the server's answer, as a desktop
  browser can't open the app. A real-phone check stays part of the release.
- Verified App Links may come back later as extra hardening, beside this link,
  not instead of it.
- Changing the link means changing `appSignInRedirectUris` and the Gradle
  property together; an app built with the old link can no longer sign in.
