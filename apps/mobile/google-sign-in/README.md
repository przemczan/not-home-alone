# Google sign-in

On the Play build, "Continue with Google" signs a member in with the Google
account on the phone ([ADR 0026](../../../docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md)).
It works only with Google clients in the publisher's Google Cloud project.
This page says how to create them. It is done by hand: the clients live in
Google Cloud, outside this repository.

## What to create

One project holds three OAuth clients, as an Android client takes one
fingerprint:

| Client  | Package                              | Fingerprint (SHA-1)                       |
| ------- | ------------------------------------ | ----------------------------------------- |
| Web     | none                                 | none                                      |
| Android | `com.notnullsoft.nothomealone`       | the release key                           |
| Android | `com.notnullsoft.nothomealone.debug` | the debug key `androidApp/debug.keystore` |

Play signs the app with our own release key, which is also the key we upload
with ([0024](../../../docs/mobile-app/decisions/0024-app-releases.md)), so one
client covers both the builds Play signs and the ones installed before Play
re-signs them.

The Web client's ID is the one the app and the server use. The Android
clients are what let Google issue a token to the app at all; the app never
holds their IDs.

1. In [Google Cloud console](https://console.cloud.google.com/) pick the
   publisher's project (or create one).
2. **APIs & Services › OAuth consent screen:** set the app name, the support
   email and the publisher's domain. The scopes are the defaults (`openid`,
   `email`, `profile`). Publish the app to production, or only test users can
   sign in.
3. **Credentials › Create credentials › OAuth client ID:**
   - type **Web application**, any name. No redirect URI is needed. Copy its
     client ID;
   - type **Android**, with the package `com.notnullsoft.nothomealone` and
     the SHA-1 of the release key;
   - type **Android**, with the package `com.notnullsoft.nothomealone.debug`
     and the SHA-1 of the debug key.

## Reading a SHA-1

Google wants the certificate's SHA-1, in the form `AA:BB:...` (20 pairs).

- **Debug key:**
  `keytool -list -v -keystore apps/mobile/androidApp/debug.keystore -alias androiddebugkey -storepass android`
  and read the `SHA1:` line. The key is committed, so every developer's
  debug build has the same fingerprint.
- **Release key:** the same command with the release keystore, its alias and
  its password ([releasing.md](../../../docs/mobile-app/releasing.md)). Play
  Console › Test and release › App integrity › App signing shows the
  app-signing key's SHA-1, which must be the same. If it isn't, the app wasn't
  enrolled with our own key: register Play's key in another Android client
  too.
- **F-Droid:** F-Droid publishes our signed APK, so its builds carry the
  release key too. They include no Google library and show no Google button,
  so this feature needs nothing more for them.

## Where the Web client ID goes

The ID has one source, in two places that must change together, in one
change:

- `publisherGoogleServerClientId` in `packages/contracts/src/app-sign-in.ts`
  (the server trusts it as the token's audience);
- `nha.googleServerClientId` in `apps/mobile/gradle.properties` (the app
  passes it as `serverClientId`).

`packages/contracts/src/app-sign-in-link.test.ts` fails when they differ.
Both ship empty, which turns the feature off: the button is hidden and the
server reports `googleAccountSignIn: false`.

## Checking it on a real phone

No automated check reaches Google, so this is the only proof the chain works.

1. Install the Play debug build (`com.notnullsoft.nothomealone.debug`) on a
   phone that has a Google account added.
2. Have a family server with an **enabled Google provider**, and a member
   who has already **linked that Google account** (Profile › sign-in
   methods, in the browser).
3. In the app, enter the server's address. "Continue with Google" shows
   above the browser button.
4. Choose the account. The app should land on Today with no browser. In
   the member's sessions, a new app session is listed; the audit log has
   `sign-in.succeeded` with method `google-account`.
5. Try an account that is not linked: the app says sign-in failed, and the
   audit log has `sign-in.failed`.

If the account picker answers an error, check the package name and the SHA-1
of the build you installed against the Android client, and that the Web
client ID is the same in both places.

## Self-built apps

A build signed with your own key is a different app to Google. Create your
own Web client and Android clients for your package and key, put your Web
client ID in both places above, and rebuild. Your server must then trust that
audience, so it needs the same `publisherGoogleServerClientId` value in its
contracts build. Without that, leave the ID empty and sign in through the
browser.
