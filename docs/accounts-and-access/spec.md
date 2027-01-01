# Accounts and access spec

How members join and sign in, what roles and permissions they hold, which
account options they have, what the audit log records, family settings and
connections. Each fact links its ADR.

## Sign-in

- **Sign-in methods** ([0001](decisions/0001-sign-in-methods.md)): any member
  may sign in with a linked SSO sign-in, a username and password, or a
  passkey, and may have several; the last one can't be removed. Passwords
  follow not-unreachable's rules (12 characters, breached-password list,
  argon2id).
- **Rate limits** ([0019](decisions/0019-sign-in-rate-limits.md)): per IP,
  30 failed attempts a minute and 100 an hour, changeable by admins;
  successful sign-ins don't count, so a household behind one router signs in
  at once. Per account and IP, a delay after 5 failures (1 s doubling to
  60 s); per account, a 15-minute lock after 20 in an hour. The overall API limit (600 a minute)
  is keyed by session once signed in. The calendar's iCal feed has its own
  ([0022](decisions/0022-ical-feed-rate-limit.md)).
- **SSO providers** ([0002](decisions/0002-sso-providers.md),
  [0029](decisions/0029-facebook-and-microsoft-sign-in.md),
  [0030](decisions/0030-apple-sign-in.md)): Google, GitHub, Facebook,
  Microsoft, Apple and generic OIDC, any number of each, set up by an admin.
  - **Set-up:** in **Settings › Sign-in › Providers**: kind (fixed once
    added), name (the button's words), a generic provider's issuer, client ID,
    write-only client secret sealed with the instance's secret key, and an
    enabled switch; a Microsoft provider's accounts (personal, personal and
    work or school, or one organisation by its tenant ID), which set its
    issuer; an Apple provider's Services ID (its client ID), Team ID, Key ID
    and write-only `.p8` private key, from which the server signs Apple's
    client secret itself. The dialog shows the redirect URI to register,
    `<PUBLIC_ORIGIN>/api/v1/sso/<provider id>/callback`, before saving. A
    generic issuer is checked by discovery and must name itself exactly;
    it is `https://`, or a loopback `http://` outside production for a test
    provider. One provider per issuer, and a Microsoft provider for personal
    and work or school accounts is the family's only Microsoft provider.
    Every change needs a recent sign-in.
  - **Enabled:** only enabled providers show on the sign-in, join and confirm
    pages; a disabled one signs no one in, and its links wait. A provider with
    linked sign-ins can be disabled, not removed, and its issuer can't change,
    nor a Facebook or Microsoft provider's client ID or Microsoft accounts,
    nor an Apple provider's Team ID.
  - **Matching:** on (issuer, subject) only, never by email; each sign-in refreshes the link's email and verified
    flag ([0027](decisions/0027-confirmed-email.md)); GitHub's subject
    is the account's numeric id, Facebook's and Microsoft's are scoped to
    the client ID, Apple's to the developer team. Apple's private-relay email
    counts as confirmed. A Microsoft provider for every tenant takes a token only
    when its issuer is the template with the token's own `tid` filled in. With no public sign-up, an identity no member
    has linked is refused, saying the same as any other failed SSO sign-in.
  - **The round trip:** authorization code with PKCE S256, state and nonce,
    the ID token's signature checked; a 10-minute, single-use flow in the
    `__Host-nha_sso` cookie (SameSite=Lax). Apple posts its answer from its
    own site (`form_post`): a cookie-less route keeps it with the open flow
    and redirects to the callback with a one-time reference, so the cookie
    still comes along.
  - **Second factor:** applies as after a password: a member with one gets
    the code step when the provider sends them back.
  - **Linking** ([0001](decisions/0001-sign-in-methods.md)): a member links
    an enabled provider on **Account › Sign-in methods**, with a recent
    sign-in; an identity linked to another member is refused. They unlink
    their own, a Parent a Child's and an admin anyone's on the member's page
    ([0012](decisions/0012-parent-manages-child.md)); unlinking ends no
    session. The last sign-in method can't be unlinked: a Parent sets a
    one-time password first.
  - **Joining** ([0004](decisions/0004-joining.md)): an invitee types a
    username and display name, then joins with an enabled provider instead of
    a password; the member gets the invitation's role and the link, and is
    signed in.
  - **Confirming:** a recent sign-in may be renewed by signing in again with
    one of the member's linked, enabled providers; a member without a
    password has only that.
  - **Audit log:** SSO sign-ins, failures (with the reason, never told to the
    browser) and confirmations name the provider; providers added, changed
    (the fields, never their values) and removed; links added and removed,
    by the member or a manager; an invitation accepted with a provider.
- **Second factor** ([0003](decisions/0003-second-factor-and-passkeys.md)):
  required for admins (authenticator app or passkey, plus 10 recovery codes),
  optional for everyone else. A passkey always asks for user verification, so
  it signs in on its own and meets the admin's rule.
  - **When the second step applies:** worked out from what the member has,
    never stored. It applies when the member is an admin with a second factor
    or has an authenticator app; then a password or SSO sign-in asks for it,
    and a passkey, an authenticator app or a recovery code answers it. For anyone
    else a passkey is a sign-in method only, and brings no recovery codes.
  - **Passkeys:** WebAuthn, user verification always required, discoverable,
    attestation `none`, at most 20 per member. The relying-party ID is the
    host name of `PUBLIC_ORIGIN`, so passkeys work only there, never at a LAN
    address. Signing in with one takes no username, never asks for a second
    step, and honours "This is a shared device"; a sign count that goes back
    is refused. Each ceremony's challenge lasts 5 minutes and works once.
    Members add, name, rename and remove them in Account › Sign-in methods
    with a recent sign-in, which a member with no password confirms with a
    passkey. A set-up link and `/join` offer a passkey instead of a password;
    the first and reset admin may enrol one as their second factor.
  - **Passkeys in the Android app**
    ([mobile-app 0025](../mobile-app/decisions/0025-native-passkeys-on-android.md)):
    every server serves `/.well-known/assetlinks.json`, signed out, letting
    the app's release build (`com.notnullsoft.nothomealone`, the one release
    certificate) use its passkeys through Credential Manager, and the debug
    build too outside production. Its verifier accepts those builds'
    `android:apk-key-hash:` origins next to `PUBLIC_ORIGIN`, with the same
    relying-party ID. With a bearer token, a ceremony's options set no
    WebAuthn cookie, and the finish of adding a passkey or confirming it's
    you names the challenge the passkey signed;
    the challenge must still be one the server issued, for the same purpose,
    member and session, and works once. `GET /api/meta` answers
    `appPasskeys: true` when `PUBLIC_ORIGIN` is https; otherwise, on an older
    server, or when Credential Manager can't verify the asset links (a server
    only on a LAN or Tailscale), the app uses the browser as before. The
    builds are fixed in `packages/contracts` (`androidApps`); there is no
    setting for them.
  - **Admins:** passkeys and authenticator apps together meet the rule, and
    the last of them can't be removed (409). A member with only a passkey who
    is made admin has no active admin session until they save 10 recovery
    codes. An admin with only a passkey who stops being admin loses their
    recovery codes, as the second step turns off.
  - **Authenticator app:** RFC 6238 codes (SHA-1, 6 digits, 30 s), a code of
    the step before or after accepted too. A code works once: never for a step
    at or before the last one used. The secret is sealed with the instance's
    secret key ([installation 0008](../installation/decisions/0008-secret-key-in-archives.md)).
    Adding one shows a QR code and a setup key for 15 minutes, and gives the
    same secret as an `otpauth://` link, which the mobile app opens in an
    authenticator app on the same phone; the first code confirms it.
  - **Recovery codes:** 10, `xxxxx-xxxxx` in base32, shown once, with the
    member's first second factor; each works once, kept only as an HMAC under
    the secret key. The member may replace all 10 at any time. A member who
    isn't an admin and removes their last second factor loses their codes too.
  - **At sign-in:** a member with a second factor gets a 5-minute challenge
    after their password (cookie `__Host-nha_challenge`), answered with the
    app's code or a recovery code. The 5th wrong code voids it, and every
    wrong code counts toward the sign-in limits. The session starts only then,
    on the kind of device the password step asked for.
  - **Admins** ([0005](decisions/0005-first-admin.md)): the first admin's and
    a reset admin's set-up link enrols an authenticator app before it is used.
    A member marked admin without a second factor acts as a Parent, and admin
    actions answer `second-factor-enrolment-required`, until they add one. An
    admin's last second factor can't be removed. `reset-admin` removes the
    admin's second factors and recovery codes with their password.
- **Account › Sign-in methods** ([0001](decisions/0001-sign-in-methods.md)):
  the member's own password, linked SSO sign-ins, second factors and recovery
  codes. Every change
  needs a recent sign-in. A new password follows the rules and must differ;
  it ends the member's other sessions and renews this one's token. Confirming
  the password or a passkey, or changing the password, on an app session keeps
  its bearer token and only renews the recent sign-in time; browser sessions
  still get a new token.
- **Mobile app** ([0016](decisions/0016-mobile-app-sign-in.md)): signs in
  through the system browser with PKCE, gets a one-time code through a verified app
  link (single use, about 60 s) and swaps it for its bearer token
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
  Built on the server, in these steps:
  - The app opens `/app-sign-in?redirect_uri=…&code_challenge=…&code_challenge_method=S256&state=…`
    in the system browser. A signed-out member signs in by any method
    (password with second factor, passkey, SSO) and returns there through
    `next`.
  - The member confirms. The browser calls `POST /api/v1/app-sign-in/codes`
    and is sent to the app link with `code` and `state`.
  - The code is stored only as a SHA-256 hash, lasts 60 seconds, works once,
    and is bound to the PKCE S256 challenge and the exact redirect link.
  - The app calls `POST /api/v1/app-sign-in/token` with `code`,
    `codeVerifier` and `redirectUri` and gets `{ token, session }`: a bearer
    token on a new own-device server-side session with `client: "app"`. The
    token is stored as a hash; the session is listed as an app session in the
    member's sessions and ended like any other.
  - Every failed swap answers `app-sign-in-code-invalid` and counts against the
    per-address failed sign-in limit. Reusing a code ends the session it
    started and is audited.
  - **The app link:** the allowed app-link list (`appSignInRedirectUris` in
    `packages/contracts`) holds only
    `com.notnullsoft.nothomealone:/app-sign-in`, on the app's own private-use
    scheme, so it opens the app from any family's server with no domain to
    verify; every other link is refused with `app-sign-in-redirect-invalid`.
    There is no setting or environment variable for it
    ([mobile-app 0023](../mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md)).
  - **Phone Google account** ([0026](decisions/0026-phone-google-account-sign-in.md)):
    on the Play build the app also signs in without the browser. Android's
    account picker gives a Google ID token; the app posts it with a
    single-use server nonce (`POST /api/v1/app-sign-in/google/nonce`, 5
    minutes, stored as a hash) to `POST /api/v1/app-sign-in/google`. The server
    checks Google's signature, issuer, audience (the publisher's Google Web
    client, `publisherGoogleServerClientId` in `packages/contracts`), times
    and nonce, then matches (issuer, subject) against the links of an
    enabled Google provider, as in [0002](decisions/0002-sso-providers.md).
    It never creates a link or a member. Success starts a new own-device app
    session. Every failure answers `sign-in-failed` and counts against the
    sign-in limits; a member who must confirm with a second factor gets
    `second-factor-required` and the app opens the browser sign-in. The audit
    log records `sign-in.succeeded` or `sign-in.failed` with method
    `google-account`, never the token, nonce or email.
    `GET /api/v1/sso/providers` answers `googleAccountSignIn`, true when the
    family has an enabled Google provider and the client ID is set. **For the
    operator:** phone sign-in needs an enabled Google provider, and a member
    must have linked their Google account first; there is nothing else to set
    up. F-Droid builds keep the browser sign-in only.
  - **Passkey** ([mobile-app 0025](../mobile-app/decisions/0025-native-passkeys-on-android.md)):
    when `/api/meta` answers `appPasskeys`, the app also signs in with a
    passkey through Credential Manager. It asks
    `POST /api/v1/app-sign-in/passkey/options` for options any of the
    instance's passkeys may answer, and posts the passkey's answer to
    `POST /api/v1/app-sign-in/passkey`, which finds the challenge in it; neither
    sets a cookie. Success starts a new own-device app session and answers its
    bearer token, and never asks for a second step. An unknown passkey, a used
    or expired challenge, a sign count that went back or a disabled member
    answers `sign-in-failed` and counts against the sign-in limits. The audit
    log records method `passkey`, as in the browser.
- **Bearer token:** every `/api/v1` route accepts `Authorization: Bearer <token>`
  next to the cookie. A request with an `Authorization: Bearer` header is
  resolved from it alone: an app token only by bearer, a browser token only by
  cookie. Bearer requests and the token swap skip the Origin and
  `x-nha-request` checks. Another scheme, such as the `Basic` credentials of a
  proxy in front of the instance, is no session: the request is a cookie
  request, with its checks. A token is never accepted in the query string.
- **Audit** ([0015](decisions/0015-audit-log.md)): `app-sign-in.code-issued`,
  `sign-in.succeeded` and `sign-in.failed` with method `app-code`, and
  `app-sign-in.code-reused`. None holds a code, verifier or token.
- No public sign-up, no self-service password reset. Email codes: none; email
  is sent only when an admin has set a mail server
  ([architecture 0020](../architecture/decisions/0020-email.md)).

## Sessions

- Server-side, one model for browsers and apps
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
- **Lifetimes** ([0008](decisions/0008-session-lifetimes.md)), the same for
  every role. Admins change them in **Settings › Sign-in**, and a change
  applies at once, to sessions already signed in too:

| Device | Ends after unused | Ends at most after |
|---|---|---|
| Own device (web or app) | 30 days | 180 days |
| Shared device | 1 hour | 12 hours |

- **Shared device** ([0007](decisions/0007-shared-devices.md)): each member
  signs in as themselves and picks **This is a shared device**. A device
  signed in as the household comes later, with the Kitchen screen.
- **Account › Sessions** lists every device the member is signed in on: the
  device, whether it is shared, when it signed in and was last used, and its
  IP address. The member ends any one session, or all of them, and that
  device is signed out at its next request. Ending sessions needs no recent
  sign-in.
- **Web push** ([notifications 0005](../notifications/decisions/0005-web-push.md)):
  a push subscription belongs to its session and ends with it, however the
  session ends. Push is not offered on a shared device.
- Sign-ins, ended sessions and lifetime changes are written to the
  [audit log](#audit-log). Sessions that time out are not.
- **Recent sign-in** ([0008](decisions/0008-session-lifetimes.md)): within the
  last 10 minutes, needed to change a password, email, sign-in methods or
  second factors, and for admin changes.

## Joining

- **First admin** ([0005](decisions/0005-first-admin.md)): the installer
  prints a one-time **set-up link** (1 hour); that person sets a username,
  display name and password, enrols a second factor and saves recovery codes,
  then gives the optional family name and confirms the family time zone
  ([product 0016](../product/decisions/0016-family-name.md),
  [0021](decisions/0021-family-time-zone.md)). A server command prints a new
  link, and is the last resort for a locked-out only admin.
- **Invitation** ([0004](decisions/0004-joining.md)): made by an admin, with
  the role preset; a link to copy or an email when SMTP is set; single use,
  7 days by default, revocable. The invitee sets a password or joins with an
  enabled SSO provider ([Sign-in](#sign-in)).
  - **Once joined:** on a phone, over https, the page offers "Open in the app",
    which fills the server's address in there
    ([mobile-app 0016](../mobile-app/decisions/0016-sign-in-from-the-server-address.md)),
    and "Continue in the browser". Elsewhere they go to Today.
  - **Email and language:** both optional. The email is trimmed, lowercased
    and kept on the invitation; the language is English or Polish, and none
    means the instance's default. It isn't matched against members' emails.
  - **Sending:** with SMTP set
    ([email foundation](../architecture/decisions/0020-email.md)) the
    invitation is also emailed, with the same link, in the shared email
    layout and the invitation's language. The link is absolute, on the
    instance's origin.
  - **Outcome:** the admin sees whether it was sent, no mail server is set up
    (the link is still to copy; the email is kept), or it failed with its
    reason (connection failed, sign-in to the mail server refused, email or
    address rejected). A failure never blocks the invitation: it is created
    and its link shown to copy.
  - **Open invitations** show the address and when it was last emailed.
  - **Send again** (admin, recent sign-in): only the link's hash is stored,
    so it issues a new link and the old one stops working. The new link is
    emailed and also shown to copy. Refused when no mail server is set (the
    old link keeps working), when the invitation has no email, or when it
    isn't open.
- **Added directly** ([0004](decisions/0004-joining.md)): an admin, or a
  Parent for a Child, creates the account and hands over a one-time set-up
  link in person.

## Members without email

- Email is optional for every member
  ([0006](decisions/0006-members-without-email.md)). A typed email stays
  pending and is used for nothing until the member opens the link sent to it
  ([0027](decisions/0027-confirmed-email.md)).
- A member without email signs in with a username and password, or a passkey.
- A Parent (for a Child) or an admin resets their password: a one-time
  password the member changes at their next sign-in, or a set-up link, handed
  over in person.

## Roles and permissions

- **Roles** ([0009](decisions/0009-roles.md)): **Parent** and **Child**,
  fixed. A flatmate or grandparent is a Parent.
- **Admin** ([0010](decisions/0010-several-admins.md)): a mark any number of
  Parents may hold; there is always at least one.
- **Module permission** ([0011](decisions/0011-permissions-and-item-ownership.md)):
  edit, view or none, per module per member, starting from the role's
  defaults. A Parent changes a Child's, an admin anyone's.

Role defaults per module ([0017](decisions/0017-role-defaults-per-module.md)),
each also stated in its module's spec:

| Role | [Shopping list](../shopping-list/spec.md#who-may-do-what) | [Notes](../notes/spec.md#who-may-do-what) | [Chat](../chat/spec.md#who-may-do-what) | [Tasks](../tasks/spec.md#who-may-do-what) | [Calendar](../calendar/spec.md#who-may-do-what) | [Documents](../documents/spec.md#who-may-do-what) |
|---|---|---|---|---|---|---|
| Parent | edit | edit | edit | edit | edit | edit |
| Child | edit | edit | edit | view | view | view |

What each role may do beyond its module permissions (Admin is a Parent marked
admin):

| Action | Child | Parent | Admin |
|---|---|---|---|
| See and edit shared items, as the module permission allows | yes | yes | yes |
| Delete their own items | yes | yes | yes |
| Delete another member's shared item | no | yes | yes |
| Read another member's private items | no | no | no |
| Approve or send back a Child's task; undo an approval ([0018](decisions/0018-tasks-parent-only-actions.md)) | no | yes | yes |
| Set a task's points; add or take away points by hand ([0018](decisions/0018-tasks-parent-only-actions.md)) | no | yes | yes |
| Manage rewards; mark a Child's reward given or turn it down ([0018](decisions/0018-tasks-parent-only-actions.md)) | no | yes | yes |
| Set a Child's profile birthday ([0020](decisions/0020-profile-birthday.md)) | own only | yes | yes |
| Add a Child directly; manage a Child's account | no | yes | yes |
| Invite a member | no | no | yes |
| Manage a Parent's account; mark or unmark an admin | no | no | yes |
| Delete their own account | no | yes | yes, unless the last admin |
| Set up sign-in providers, session lifetimes, audit log retention, the sign-in rate limit | no | no | yes |
| Set the family name and time zone | no | no | yes |
| Allow assistants; make and end integration sessions, webhooks and the AI provider ([0031](decisions/0031-connections.md)) | no | no | yes |
| Connect an assistant of their own, once allowed ([0031](decisions/0031-connections.md)) | no | yes | yes |
| Read the whole audit log (each member sees their own sign-ins) | no | no | yes |

Any Parent approves a Child's finished task with points; a Parent's is done
at once ([tasks 0003](../tasks/decisions/0003-approval-and-points.md)). Only
an admin switches a module on or off ([modules 0004](../modules/decisions/0004-who-switches.md)).

## Item ownership

- Every item belongs to the member who made it
  ([0011](decisions/0011-permissions-and-item-ownership.md)).
- A **private item** is seen only by its owner, never by a Parent or an admin.
- A **shared item** is seen by every member with view on its module and edited
  by every member with edit; only its owner, a Parent or an admin deletes it.
- Sharing with chosen members, and where a module departs from the default
  meaning of edit and delete, are each module's to decide
  ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)).

## Account options

- **Profile** ([0013](decisions/0013-profile-and-avatar.md)): display name;
  username, unique, changeable; optional email, confirmed by a link
  ([0027](decisions/0027-confirmed-email.md)); language; **member colour**,
  assigned on joining and changed by the member or their parent, one of
  eight or a custom colour of their own
  ([design-system 0007](../design-system/decisions/0007-member-colours.md)).
- **Time zone** ([0025](decisions/0025-member-time-zone.md)): optional, the
  member's own on their own profile, like language. Without one, the member
  has the family's time zone ([0021](decisions/0021-family-time-zone.md)), so
  a later change to it reaches them at once. Quiet hours and task reminders
  use it; screens still show the device's zone.
- **Birthday** ([calendar 0001](../calendar/decisions/0001-birthdays.md),
  [0020](decisions/0020-profile-birthday.md)): optional day and month, shown
  to every member; the year, when given, shows to every member as "Turns N".
  A Child's is set by the Child or any Parent.
- **Avatar** ([0013](decisions/0013-profile-and-avatar.md)): an uploaded
  photo, or initials in the member colour.
- **Sign-in methods:** add and remove linked SSO sign-ins, a password, passkeys
  ([0001](decisions/0001-sign-in-methods.md)).
- **Second factor:** authenticator apps, passkeys, recovery codes
  ([0003](decisions/0003-second-factor-and-passkeys.md)).
- **Sessions:** see every signed-in device and end any one or all
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
- **Own sign-in history:** the member's own sign-ins
  ([0015](decisions/0015-audit-log.md)).
- **Deleting the account:** a Parent may, except the last admin; a Child can't
  ([0014](decisions/0014-leaving-and-removing.md)).

### What a Parent manages for a Child

[0012](decisions/0012-parent-manages-child.md): edit the profile, set module
permissions, reset the password or make a set-up link, unlink sign-ins, end
sessions, disable and enable, add and remove the Child. Never read the Child's
private items. Only admins do this to a Parent.

### Removing a member

[0014](decisions/0014-leaving-and-removing.md):

- **Who:** a Parent deletes their own account in Account › Profile, unless
  they are the last admin (`last-admin`); a Child can't. A Parent removes a
  Child, and an admin anyone else, another admin too, in the member's page.
  Both need a recent sign-in and ask to confirm.
- **What is deleted:** private items and private files, through each module's
  member-removed handler ([modules 0012](../modules/decisions/0012-removed-member-handler.md)),
  called on every module, switched off or not, in the removal's transaction;
  the avatar, permissions set for the member, and unfinished uploads. Files
  leave the disk only after the transaction commits, so a failed removal
  deletes nothing.
- **What stays:** shared items, chat messages with their files, and history,
  shown under the member's display name marked **removed**. The member's row
  stays with only their display name, role and colour; `GET /members` still
  answers them, with the state `removed`, and the members list hides them.
- **What ends:** sessions at once (their open screens sign out), the password,
  second factors, recovery codes, passkeys, SSO links, set-up links, and the
  open invitations they made. Their username is free again; signing in with it
  fails like an unknown username, and every `/members/{id}` route answers
  404.
- **Audit:** one `member.removed` entry, by `self` when the member left or
  `manager` when they were removed; earlier entries stay.

### The member list on open screens

Every change to the family's member list (a member who joins, leaves or is
removed, or whose name, avatar, colour, birthday, admin mark or state changes)
sends the whole family the `members-changed` live event once it commits, so
open screens reload their members
([live updates](../live-updates/spec.md#who-gets-an-event)).

## Audit log

[0015](decisions/0015-audit-log.md):

- Records security events only: sign-ins and failures, sessions, second
  factors, passwords, invitations and set-up links, members, roles, admin
  marks and permissions, sign-in providers, module switches, settings. Never
  what members do in modules, never a secret.
- **Invitation emails:** `invitation.emailed`, with the invitation and, when it
  failed, the reason; outcome succeeded or failed. Never the address or the
  link. Nothing is recorded when no mail server is set, as nothing was tried.
- **Connections** ([0031](decisions/0031-connections.md)): `connection.made`,
  `connection.changed` (what it may reach, before and after),
  `connection.token-replaced` and `connection.ended`; never a token.
- **Webhooks** ([integrations](../integrations/webhooks.md)): `webhook.made`,
  `webhook.changed` (how it is set up, before and after),
  `webhook.secret-replaced` and `webhook.ended`; never the secret, and of its
  address only where it leads, not the path.
- **Email:** `member.email-confirmation-requested` (sent or not) and
  `member.email-changed` (change, via); never the address.
- Admins read it with filters; each member sees their own sign-ins and
  sessions.
- Kept 365 days by default, changeable by admins.
- **Server commands** ([0024](decisions/0024-server-commands-in-audit-log.md)):
  `reset-admin` writes an "admin reset" entry by "server command", naming the
  admin, what was reset and that their sessions ended; `setup-link` writes a
  set-up link made by "server command"; using either link is its own entry.
  Every other enabled admin gets an admin alert after a reset, sent from the
  command's own process and linking to the audit log
  ([notifications › Admin alerts](../notifications/spec.md#admin-alerts)); a
  failed alert never stops the reset.

## Family settings

- **Settings › Family**, changed by admins with a recent sign-in: the
  [family name](../product/decisions/0016-family-name.md) and the family time
  zone ([0021](decisions/0021-family-time-zone.md)), both first given by the
  first admin at set-up.

## Connections

Two kinds of connection call the server, and both are kept beside sessions
([0023](decisions/0023-integration-session.md),
[0031](decisions/0031-connections.md)); the whole of it is in
[integrations](../integrations/spec.md). Both are built, on the server and in
the web app.

- **An integration session**, made by an admin for Home Assistant or a script:
  - It has view or none on Calendar, Shopping list and Tasks, and three
    abilities, off by default: send notifications, create tasks, know who is
    home.
  - It sees shared items only, never private ones, and never reaches account or
    admin routes. A route refuses it unless the route table opens it.
  - Its long-lived token is shown once and stored hashed.
- **A member's assistant**, connected by a Parent or an admin once an admin
  allows assistants:
  - It has that member's permissions in the modules they ticked, private items
    included, and never deletes.
  - It signs in with OAuth on this server. Its tokens work only for `/mcp`.
- Any admin ends either at once. Making, changing and ending one are in the
  audit log.
