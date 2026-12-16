# 0022: The sign-in link is on the publisher's domain

The sign-in code returns to the app on the verified Android App Link
`https://notnullsoft.pl/nothomealone/app-sign-in`.

- **Status:** Superseded by [0023](0023-sign-in-link-on-the-apps-own-scheme.md),
  2026-12-16: the domain never verified, so members were left in the browser.
  Agreed 2026-12-16, by the CTO. `apps/mobile/app-links/`, which this
  decision names, is removed.

## Context

Sign-in runs in the system browser and ends with a redirect carrying a
one-time code ([0016](0016-sign-in-from-the-server-address.md),
[accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)).
The app must be the one that receives it. Android App Links name their host
in the manifest at build time, but every family has its own server domain.

## Decision

- **The link:** `https://notnullsoft.pl/nothomealone/app-sign-in`, on the
  publisher's own domain. The manifest's intent filter on `MainActivity`
  has `android:autoVerify="true"`, the `https` scheme, and `VIEW`,
  `BROWSABLE` and `DEFAULT`. `MainActivity` is `singleTask`: the Custom Tab
  sits on top of it in the app's task, so the link closes the tab and reaches
  the same activity through `onNewIntent`, with the pending sign-in it saved.
  `singleTop` would start a second activity above the tab instead.
- **One source:** `appSignInRedirectUris` in
  `packages/contracts/src/app-sign-in.ts`. The server issues codes only to
  links in it, and filling it turned app sign-in on. In the app,
  `nha.appSignInRedirectUri` in `apps/mobile/gradle.properties` feeds the
  manifest placeholders `appSignInHost` and `appSignInPath`, and the
  `APP_SIGN_IN_REDIRECT_URI` build constant the app sends as `redirect_uri`.
- **An agreement test:** `packages/contracts/src/app-sign-in-link.test.ts`
  fails when the Gradle property is not in `appSignInRedirectUris`, or when
  the manifest hard-codes the host or path instead of the placeholders.
- **A shared debug key:** `apps/mobile/androidApp/debug.keystore` is
  committed and used by the debug build type, so every developer's debug build
  has the same fingerprint and one `assetlinks.json` statement covers them.
- **`assetlinks.json` by hand:** the file is kept in
  [`apps/mobile/app-links`](../../../apps/mobile/app-links/README.md) and
  published by the user at `https://notnullsoft.pl/.well-known/assetlinks.json`.
  It holds the debug package now. The Release Task adds the release
  fingerprints: the upload key, the Play app-signing key, and F-Droid's key if
  F-Droid signs the build.
- **The brand check allows the domain:** `scripts/check-brand.ts` treats
  `notnullsoft.pl` as one of the publisher's names, as it does the application
  ID ([0021](0021-application-id-and-package.md)); the brand on its own still
  fails it.

## Reasons

- notnullsoft.pl is the publisher's, one domain for every family, so the
  manifest can name it at build time.
- One `/.well-known/assetlinks.json` at its root can cover all the
  publisher's apps.
- Another app can claim a custom scheme and read the code. A verified https
  link can't be claimed by an app the domain doesn't name.
- One source and a test keep the server's list and the app's manifest from
  drifting apart.
- A shared debug key means a new developer needs no change to the published
  file.

## Alternatives rejected

- **A custom scheme with PKCE:** PKCE protects the swap, but another app can
  still register the scheme and take over the redirect.
- **The family's own server as the link's host:** it differs per family, so
  the manifest can't name it, and a domain can't be verified for one app
  unless it serves that app's `assetlinks.json`.
- **A debug key per developer:** each fingerprint would need its own line in
  a file published by hand.

## Consequences

- Publishing `assetlinks.json` is a manual step outside this repository, and
  until it is live the link opens in the browser, not the app.
- No test reaches the live domain: the end-to-end test intercepts the
  redirect, so a real-phone check is part of the release
  ([app-links README](../../../apps/mobile/app-links/README.md)).
- The release statement stays empty until the Release Task adds its
  fingerprints, and the release app can't verify before then.
- Changing the link means changing `appSignInRedirectUris` and the Gradle
  property together, and publishing the file for the new domain.
- The debug keystore is public, so it signs debug builds only.
