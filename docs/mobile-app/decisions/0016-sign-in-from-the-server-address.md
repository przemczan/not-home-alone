# 0016: Sign-in starts from the server's address

The first screen asks for the family's server address and checks it against
`/api/meta`. Only then does "Continue in your browser" open a Custom Tab on
that server's sign-in page. The app finishes sign-in when the browser hands
the code back.
The link it returns on is in [0023](0023-sign-in-link-on-the-apps-own-scheme.md), the app's own scheme.
Someone who joined from an invitation opens the app from the browser with the
address already filled in, and still continues from it themselves.

- **Status:** Amended in [Joining from an invitation opens the mobile app with the server address filled in](/tasks/dcc7d069-3240-4007-a108-a21c9dc5914e), 2027-01-01: a link can fill the address in. Amended by [accounts 0026](../../accounts-and-access/decisions/0026-phone-google-account-sign-in.md), 2026-12-16, and in [Move Settings, Profile and sign-in to the new design](/tasks/20c6af63-465f-4681-b8b5-8af5204800a6), 2026-12-23: the first and last screens have a dock, and a passkey comes before the browser where the phone can use one. Agreed 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now.

## Context

Every family runs its own server, so the app can't know where to sign in
until it is told. Sign-in runs in the system browser with PKCE and a one-time
code ([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md),
[architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).
The app calls `GET /api/meta` at start to agree an API version
([0004](0004-generated-api-client.md),
[architecture 0014](../../architecture/decisions/0014-telling-old-apps-to-update.md)).

## Decision

1. **Server address:**
   - One field. The keyboard is the URL keyboard. `https://` is implied.
   - The hint names who to ask. Continue calls `GET /api/meta`.
   - Each failure has its own message under the field: can't reach it, not
     a NotHomeAlone server, no https, an untrusted certificate.
   - No API version in common goes to the version prompt
     ([0018](0018-version-prompt.md)).
   - **Opened from a link:** `com.notnullsoft.nothomealone:/server-address?address=<host>`
     fills the field in, on the scheme of
     [0023](0023-sign-in-link-on-the-apps-own-scheme.md). The hint then says the
     address came from a link. Nothing is checked or kept until Continue, as any
     web page can send such a link. Signed in, the link does nothing. Signed out
     with another server kept, the address screen opens, and the kept server
     stays kept until Continue.
   - **Where the link is:** the web app's join page, once the person has
     joined, as "Open in the app" on an Android or iOS browser over https.
     Before joining they have no account to sign in with. The page also says
     what to do without the app, with "Continue in the browser".
2. **Sign in:**
   - It says "Welcome" until someone has signed in on that phone, and "Welcome
     back" from then on, after signing out or changing the server too.
   - The confirmed server is a row that opens step 1 again.
   - The ways to sign in are buttons in the dock. The accent one is "Sign in
     with a passkey" where the phone and server can use one in the app, and
     otherwise "Continue in your browser". Google and the browser are the
     others.
3. **Custom Tab:** the browser's own tab on the server's sign-in page.
   Every sign-in method works as on the web. The app draws nothing in it.
4. **Return:** the app link brings the one-time code back. "Linking
   this phone" and its steps show while the code is swapped for the token,
   which goes into the `SecureStore` ([0006](0006-secure-storage-cache-offline.md)).
5. **Failure:** an expired, cancelled or refused code shows why, with
   "Try again" (a new PKCE pair) and "Change the server".
6. The address is kept, so the next sign-in skips step 1. Signing out keeps
   the address and clears everything else.

The link doesn't bring a QR code back. There is none on the phone, either to scan the address or to sign in.
Scanning needs a signed-in second device, which a new phone in a family
often doesn't have
([accounts 0016](../../accounts-and-access/decisions/0016-mobile-app-sign-in.md)).

## Reasons

- The address is the one thing only the family knows, so it comes first, and
  checking it early turns a typo into a clear message rather than a browser
  error page.
- One sentence on the ways to sign in makes the jump to the browser expected,
  not alarming.
- An invitee already has the server open in their browser, so typing its
  address again is work the link can save.
- Keeping the address saves the commonest re-sign-in step.

## Alternatives rejected

- **Address and sign-in on one screen:** the browser can't open until the
  address is checked, so the button would be disabled most of the time.
- **The button before joining:** the app would open on a sign-in the invitee
  can't pass yet.
- **Checking a linked address at once:** a web page could then send the app to
  a server of its choice without the member reading the address.
- **Discovering servers on the local network:** works only at home, and
  needs a protocol the server doesn't have.
- **An embedded web view for the sign-in page:** ruled out by accounts 0016.
