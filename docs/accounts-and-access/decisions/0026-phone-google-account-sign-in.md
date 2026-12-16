# 0026: Sign in with the phone's Google account on the Play build

On the Play build the app also signs in with the Google account on the phone,
checked against one fixed audience, the publisher's Google Web client. The
browser sign-in stays for everything else.

- **Status:** agreed, 2026-12-16, in [Sign in with the phone's Google account](/tasks/066d85a0-d191-43b2-ba3f-a4e2882b643a). Amends [0016](0016-mobile-app-sign-in.md).

## Context

[0016](0016-mobile-app-sign-in.md) signs the app in through the system
browser. Until the App Link verifies, the browser does not return to the app
after the member chooses a server, and a member who signs in with Google on a
phone that already holds the account has to pick it again in the browser.

Android has its own account picker (Credential Manager, "Sign in with
Google"), which gives the app a Google ID token without leaving the app. A
server can trust that token only for an audience it knows. Google lets just one
Cloud project register an Android OAuth client for a package name and signing
certificate fingerprint, so a family cannot register its own client for the
published app.

## Decision

- **The sign-in screen on the Play build also offers "Continue with
  Google".** The app gets a Google ID token from the account picker and posts
  it, with a server nonce, to `POST /api/v1/app-sign-in/google`. The nonce
  comes from `POST /api/v1/app-sign-in/google/nonce`
  (`packages/contracts/src/app-sign-in.ts`).
- **The server checks the token:** Google's signature (the keys at
  `https://www.googleapis.com/oauth2/v3/certs`), the issuer, the audience, the
  expiry and issue times, and the nonce. Both `https://accounts.google.com`
  and `accounts.google.com` are accepted and read as
  `https://accounts.google.com`, the issuer Google providers store. The nonce
  is single use, lives 5 minutes, is stored only as a hash and is used up by
  the attempt.
- **The account matches as in [0002](0002-sso-providers.md):** on (issuer,
  subject), against the links the family's members already made with an
  enabled Google provider. Phone sign-in never creates a link or a member.
  Success starts a new own-device app session with a bearer token, as in 0016.
- **One fixed audience: the publisher's Google Web client.** The publisher's
  Cloud project holds the Android clients (`com.notnullsoft.nothomealone` with
  the release fingerprints, and `com.notnullsoft.nothomealone.debug` with the
  committed debug key `apps/mobile/androidApp/debug.keystore`) and one Web
  client. The app passes the Web client's ID as `serverClientId`, so it is the
  token's `aud`. Every server trusts that one audience. This followed the
  publisher's-domain pattern of
  [mobile-app 0022](../../mobile-app/decisions/0022-sign-in-link-on-the-publishers-domain.md),
  since replaced for the browser sign-in by the app's own scheme
  ([mobile-app 0023](../../mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md)).
- **(Issuer, subject) still matches.** Google's `sub` is the same for an
  account across every client of every project; it is not pairwise. A link a
  member made in the browser through the family's own Google web client
  therefore matches a token minted for the publisher's client.
- **One source for the client ID:** `publisherGoogleServerClientId` in
  `packages/contracts/src/app-sign-in.ts` and `nha.googleServerClientId` in
  `apps/mobile/gradle.properties`. A test
  (`packages/contracts/src/app-sign-in-link.test.ts`) fails when they differ.
  Empty means the feature is off: the button is hidden and the server reports
  `googleAccountSignIn: false`. It ships empty until the publisher creates the
  clients.
- **Offered whenever the family has an enabled Google provider and the client
  ID is set.** There is no admin setting, because it only matches links the
  family already made. `GET /api/v1/sso/providers` answers
  `googleAccountSignIn`. A later off switch would be server configuration.
- **Failures:** every one answers the same `sign-in-failed` and counts against
  the sign-in limits ([0019](0019-sign-in-rate-limits.md)). The audit log gets
  `sign-in.succeeded` or `sign-in.failed` with method `google-account`, the
  provider ID and the SSO failure reasons, never the token, nonce or email.
- **Second factor:** a member who must confirm with a second factor gets
  `second-factor-required`. The app says so and opens the browser sign-in. There
  stays one second-factor flow; a native code step would be a later decision.
- **F-Droid builds hold no Google library** and keep the browser sign-in only.
  A self-built app with its own signing key needs its own Google clients and
  its own client ID in both places.

## Reasons

- No browser round trip. It also worked while the App Link was unverified,
  before [mobile-app 0023](../../mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md)
  made the browser sign-in return to the app from any server.
- The server trusts one audience it knows, so no family has to touch Google
  Cloud for the app.
- Matching on (issuer, subject) keeps the rule of 0002: no email matching, no
  new accounts, nothing a member has not linked.

## Alternatives rejected

- **A Google client per family:** Google allows one project per package name
  and fingerprint, so a family cannot create the Android client.
- **Trusting any audience:** a token minted for another app could sign in.
- **Matching by email, or creating members on first sign-in:** against 0002.
- **An admin switch now:** it would guard nothing the links do not already
  guard.
- **Handling the second factor in the app now:** a second flow to build and
  keep safe; the browser already does it.
