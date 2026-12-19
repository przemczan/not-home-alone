# 0028: A demo mode drops the second-factor rule so an app store can review the app

A server setting, `DEMO_MODE`, off by default, lets admins sign in without a
second factor on a separate demo server. Every other protection stays.

- **Status:** agreed, 2026-12-19, in [Demo mode: skip 2FA and other sign-in blockers so Google Play can review the app](/tasks/0db7797a-89bd-47bb-a85e-d644c8489e1d). Amends [0003](0003-second-factor-and-passkeys.md) and [0005](0005-first-admin.md).

## Context

Google Play's reviewers open the app and must sign in with a username and
password they are given in the Play Console's App access form. They can't use
an authenticator code, a passkey prompt or an email code. An admin must have a
second factor ([0003](0003-second-factor-and-passkeys.md)) and the first admin
enrols one at set-up ([0005](0005-first-admin.md)), so a demo server with an
admin account blocks them.

## Decision

`DEMO_MODE` is a setting of the server (`true` or `false`, off by default) in
`/etc/nothomealone/config.env` or the container's environment. There is no
switch in the app.

In demo mode:

- No admin needs a second factor. A Parent marked admin acts as admin at once,
  and the session never asks to enrol a second factor or save recovery codes.
- The first admin's set-up link, and an admin-reset link, may skip the second
  factor and the recovery codes. The web set-up page drops its "second step":
  Your account, then Your family.
- An admin may still add a second factor in Account › Sign-in methods. An
  admin who has one is still asked for it at sign-in.
- `GET /api/v1/instance` answers `demoMode: true`, and the web shows a
  warning banner on every page, signed-out pages and the sign-in page too:
  "Demo: this server is for trying out the app. Don't keep real family data
  here."
- The server logs a warning when it starts.

Kept as they are:

- **Sign-in rate limits, the delay and the 15-minute lock**
  ([0019](0019-sign-in-rate-limits.md)). They count failed attempts only, so a
  reviewer with the right password never meets them, and a public demo server
  needs them more.
- **HTTPS, `__Host-` secure cookies and `PUBLIC_ORIGIN`.** The Android app
  accepts only https server addresses
  ([mobile-app 0016](../../mobile-app/decisions/0016-sign-in-from-the-server-address.md)).
- **Email confirmation** ([0027](0027-confirmed-email.md)): it blocks no
  sign-in.
- **No public sign-up and no approval step** ([0004](0004-joining.md)). The
  owner creates the reviewer's account by hand, by invitation or "added
  directly", opens its set-up link and sets the password, and adds any data.
  The reviewer's account should be a Parent, and an admin only if the review
  needs the admin screens.
- **Set-up link lifetimes** ([0005](0005-first-admin.md)): the owner opens the
  links, not the reviewer.
- **Passkeys** stay optional ([0003](0003-second-factor-and-passkeys.md)).
- **The notification permission sheet**
  ([mobile-app 0020](../../mobile-app/decisions/0020-notification-permission-in-context.md))
  can be skipped with "Not now", and push isn't needed to use the app.
- **The version prompt**
  ([mobile-app 0018](../../mobile-app/decisions/0018-version-prompt.md)): the
  demo server must run a release whose API version the reviewed app speaks.
- **No sample data and no scheduled reset.** The owner keeps the demo's data.
- **The banner is web only.** The Android app's own screens show none; the
  reviewer sees it on the sign-in page, which the app opens in its browser tab
  ([0016](0016-mobile-app-sign-in.md)).

The [demo mode guide](../../guides/demo-mode.md) says how to set one up.

## Reasons

- A reviewer can't pass a second factor, and the admin rule in
  [0003](0003-second-factor-and-passkeys.md) is right for a family's real
  server, so the exception is a setting of one separate server.
- Everything else guards the server against the internet, and a public demo
  server needs all of it.
- The banner and the start-up warning make a demo server hard to mistake for a
  real one.

## Alternatives rejected

- **A second deployment model or build for review:** two things to keep in
  step, for one flag.
- **A switch in the app:** an admin session, even a stolen one, could turn
  security off.
- **A fixed reviewer account, or sample data with a scheduled reset:** a
  password in the code, and more to build and keep up, when the owner can
  make the account and the data by hand.
- **Turning off the rate limits:** a reviewer never meets them, and a public
  server needs them.
