# App links

The sign-in code returns to the app on the verified Android App Link
`https://notnullsoft.pl/nothomealone/app-sign-in`
([ADR 0022](../../../docs/mobile-app/decisions/0022-sign-in-link-on-the-publishers-domain.md)).
Android opens that link in the app only when the domain vouches for the app.
`assetlinks.json` in this folder is that proof. It is published by hand: it
is served from notnullsoft.pl, outside this repository's deployment.

## The file

`assetlinks.json` is a Digital Asset Links file with one statement per
package, each with the relation `delegate_permission/common.handle_all_urls`:

| Package                              | Fingerprints                                                     |
| ------------------------------------ | ---------------------------------------------------------------- |
| `com.notnullsoft.nothomealone.debug` | The shared debug key, `apps/mobile/androidApp/debug.keystore`.   |
| `com.notnullsoft.nothomealone`       | **Pending.** The list is empty, so the release app can't verify. |

JSON has no comments, so the pending release statement is an empty
`sha256_cert_fingerprints` list. An empty list matches no certificate, so
Android never verifies the release app against it, and nobody can mistake it
for a finished entry. The Release Task fills it with the release upload key,
the Play app-signing key, and F-Droid's key if F-Droid signs the build.

## Publishing it

1. Serve the file at `https://notnullsoft.pl/.well-known/assetlinks.json`:
   - directly: HTTP 200, no redirect, and not through `www.`;
   - with `Content-Type: application/json`;
   - over valid HTTPS.
2. If notnullsoft.pl already serves an `assetlinks.json` (for not-astray, for
   example), merge: keep its statements and add ours to the same array. One
   file at the domain's root covers all the publisher's apps.
3. Change the link and the file together with the app: when a new key or
   package is added, publish the new file.

## Reading a fingerprint

The fingerprint is the certificate's SHA-256, in the form
`AA:BB:...` (32 pairs).

- **Debug key:**
  `keytool -list -v -keystore apps/mobile/androidApp/debug.keystore -alias androiddebugkey -storepass android`
- **Release upload key:** the same command with the release keystore, its
  alias and its password.
- **Play app-signing key:** Play Console › Test and release › App integrity ›
  App signing. Play re-signs the app, so users get this key, not the upload
  key.
- **F-Droid's key:** only when F-Droid signs the build. Read it from the
  signed APK with `apksigner verify --print-certs`.

## Checking it

1. Google's API shows what the domain serves:
   `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://notnullsoft.pl&relation=delegate_permission/common.handle_all_urls`
   Our statements should be in the answer.
2. On a phone with the debug app installed:
   - `adb shell pm verify-app-links --re-verify com.notnullsoft.nothomealone.debug`
   - `adb shell pm get-app-links com.notnullsoft.nothomealone.debug`

   `notnullsoft.pl` should be `verified`.

3. By hand, on a real phone: enter a server's address, sign in in the
   browser, and check that the browser hands the code back to the app and
   the app finishes signing in. No automated check reaches the live domain
   (the end-to-end test intercepts the redirect), so this is the only proof
   the whole chain works.

## If the link opens in a browser

When the link is not verified, or on a phone without the app, Android opens
it in the browser. A page at `https://notnullsoft.pl/nothomealone/app-sign-in`
saying "Open this in the NotHomeAlone app" would give the user a clear
answer instead of an error. It is optional.

## Changing the link

The link has one source, `appSignInRedirectUris` in
`packages/contracts/src/app-sign-in.ts`. The app takes it from
`nha.appSignInRedirectUri` in `apps/mobile/gradle.properties`. Change both
together: `packages/contracts/src/app-sign-in-link.test.ts` fails when the
Gradle property is not in the list, or when the manifest hard-codes the host
or path instead of the placeholders. Then publish `assetlinks.json` for the
new domain.
