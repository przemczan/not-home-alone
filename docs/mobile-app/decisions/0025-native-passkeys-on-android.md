# 0025: Native passkeys on Android

A family's server trusts the app's Android builds with its passkeys, so the app
adds passkeys, confirms it's you and signs in with Credential Manager instead
of the Custom Tab. The browser flows stay as they are, and the app falls back
to them whenever native passkeys can't work.

- **Status:** agreed, 2026-12-19, for the Initiative "Native passkeys on
  Android with Credential Manager". Corrected 2027-01-02: the asset links
  grant `handle_all_urls` as well as `get_login_creds`.

## Context

Passkeys belong to the instance's relying-party ID, the host name of
`PUBLIC_ORIGIN`
([accounts 0003](../../accounts-and-access/decisions/0003-second-factor-and-passkeys.md)).
Today the app uses them only in the system browser: sign-in runs in a Custom
Tab and returns a one-time code on the app's own scheme
([0016](0016-sign-in-from-the-server-address.md),
[0023](0023-sign-in-link-on-the-apps-own-scheme.md),
[architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).

Android's Credential Manager lets an app use a site's passkeys only when the
site says so: it fetches `https://<rp-id>/.well-known/assetlinks.json` and
looks for a statement naming the app's package and signing certificate.
[Google's passkey setup](https://developer.android.com/identity/credential-manager/prerequisites)
asks that statement for two relations,
`delegate_permission/common.handle_all_urls` and
`delegate_permission/common.get_login_creds`. The passkey's answer then
carries the origin
`android:apk-key-hash:<base64url SHA-256 of the certificate>` instead of the
site's. The app keeps no cookies, so the browser's WebAuthn cookie that names a
ceremony's challenge doesn't reach it either.

This decision first took `get_login_creds` alone to be enough. On 2027-01-02
the release app 0.14.0 on a Pixel 10a with Android 17, against a server on
1.32.0, showed the passkey, and once it was picked Google Play services
refused it with `[50152] RP ID cannot be validated.` The app got a
`TYPE_GET_PUBLIC_KEY_CREDENTIAL_DOM_EXCEPTION` with `TYPE_DATA_ERROR` and fell
back to the browser. Google's Digital Asset Links API read the file, and the
APK on GitHub has the certificate it names, so the missing `handle_all_urls`
is the most likely cause. It isn't proven until a passkey works on a phone
against a server that grants both.

Families run their own servers, many on a LAN or over Tailscale only, and
each server must decide for itself which apps it trusts.

## Decision

- **Which builds, and where they live:** `androidApps` in
  `packages/contracts/src/app-sign-in.ts`, fixed in the code like
  `appSignInRedirectUris`, never an operator's setting:
  - the release build, `com.notnullsoft.nothomealone`, with the one release
    certificate Play, F-Droid and the APK on GitHub share
    ([0024](0024-app-releases.md)), pinned in
    `apps/mobile/signing/release-certificate.txt`;
  - the debug build, `com.notnullsoft.nothomealone.debug`
    ([0021](0021-application-id-and-package.md)), with the certificate of the
    committed shared debug key
    ([0022](0022-sign-in-link-on-the-publishers-domain.md),
    [0023](0023-sign-in-link-on-the-apps-own-scheme.md)).

  `app-sign-in-link.test.ts` checks both application IDs and the release
  certificate against the app's Gradle files. A server in production
  (`NODE_ENV=production`) trusts only the release build: the debug key is
  public, so any app could be signed with it.
- **`/.well-known/assetlinks.json`:** every server answers it, signed out and
  whether or not it serves the web app, with one statement per trusted
  build, granting both `handle_all_urls` and `get_login_creds` and giving the
  build's fingerprint as uppercase, colon-separated hex. `handle_all_urls`
  doesn't by itself make the app open the server's web links: that also needs a
  verified intent filter in the app's manifest, which it doesn't have. The
  proxy examples in `deploy/proxy/` pass every path through, this one too,
  which `scripts/install/proxy-examples.test.ts` checks.
- **Origins:** the WebAuthn verifier accepts the trusted builds'
  `android:apk-key-hash:` origins next to `PUBLIC_ORIGIN`, for adding a
  passkey and for answering with one. The relying-party ID doesn't change, so
  a passkey made in the browser works in the app and the other way round.
- **No cookie for the app:** with a bearer token, the options of a ceremony set
  no WebAuthn cookie, and its finish names the challenge the passkey signed in
  its client data. The server still finds that challenge among its own live
  ones, checks its purpose and the member and session it was started for, uses
  it once, and checks the signature against it. `account/passkeys` and
  `session/confirm/passkey` work this way for the app; the browser's passkey
  sign-in keeps to its cookie, as the app signs in at its own routes below.
- **Native sign-in:** `POST /api/v1/app-sign-in/passkey/options` and
  `POST /api/v1/app-sign-in/passkey` sign the app in with a passkey alone and
  answer a bearer token on a new own-device app session, as phone Google
  account sign-in does
  ([accounts 0026](../../accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
  Every failure is `sign-in-failed` and counts against the sign-in limits. A
  passkey is the whole sign-in, so it never asks for a second step.
- **How the app knows:** `GET /api/meta` answers `appPasskeys: true` when the
  server's `PUBLIC_ORIGIN` is https. The app asks before it offers native
  passkeys.
- **When the app falls back to the Custom Tab:**
  - `appPasskeys` is false or missing: a server on plain http, or an older
    server;
  - Credential Manager can't verify the asset links: a server reached only on
    a LAN or over Tailscale, which Google's verifier can't fetch;
  - the phone has no Credential Manager provider for passkeys, or the member
    cancels and picks the browser instead.
- **What the member sees on a fallback:** when the native prompt fails for
  any reason but a cancel, the app first says the passkey couldn't be used in
  the app and sign-in continues in the browser, and opens the Custom Tab only
  when the member taps Continue in browser; Cancel or Back leaves them on
  the sign-in screen. It logs the exception's class,
  `type` and message under the `NHA-Passkeys` tag, never the options or the
  answer. A DOM security error, or an error naming the origin or the asset
  links, means the server doesn't trust the installed build's certificate.

## Reasons

- The builds are a fact about the app, released with it, like its sign-in
  link. An operator setting would let any server trust any app, and would
  break when the release key is the only one that should count.
- Leaving the debug build out in production keeps a public key from ever
  reaching a family's passkeys, while development and the end-to-end tests
  still work with the debug build.
- Reading the challenge from the signed client data is safe: the signature
  covers it, the server only accepts a challenge it issued for that purpose,
  member and session, and each works once. The app then needs no cookie jar.
- A flag in `/api/meta` is cheap to read before sign-in and needs no new
  endpoint; an older server simply lacks it.

## Alternatives rejected

- **Fingerprints as a server setting or an environment variable:** every
  operator would have to copy them, and a wrong one fails silently.
- **Trusting the debug key everywhere:** anyone could sign an app with it and
  use a family's passkeys.
- **A cookie jar in the app for the WebAuthn cookie:** more state on the phone
  for a value the passkey already signs.
- **Probing `assetlinks.json` from the app to decide:** Credential Manager uses
  Google's verifier, not the phone's network, so the app's own fetch says
  nothing about whether it will work.

## Consequences

- Native passkeys need a public https domain the internet can reach
  ([reach it with a domain](../../guides/reach-it-with-a-domain-caddy.md)). On
  a LAN or Tailscale only, the app keeps using the browser.
- Rotating the release key means changing `androidApps` and
  `release-certificate.txt` together, in a server release; until a family
  updates, the new app falls back to the browser.
- The web app and the Custom Tab flows don't change.
