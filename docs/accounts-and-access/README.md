# Accounts and access

How members sign in, what account options they have, and what each member may
see and do through roles and permissions.

- [spec.md](spec.md): sign-in and rate limits, sessions, joining, roles and permissions, item ownership, account options, the audit log, family settings and connections.

## Decisions

- [0001-sign-in-methods.md](decisions/0001-sign-in-methods.md): every member may sign in with SSO, a password or a passkey.
- [0002-sso-providers.md](decisions/0002-sso-providers.md): Google, GitHub and generic OIDC as SSO providers; Facebook and Microsoft in 0029; Apple in 0030.
- [0003-second-factor-and-passkeys.md](decisions/0003-second-factor-and-passkeys.md): a second factor for admins, passkeys for every member.
- [0004-joining.md](decisions/0004-joining.md): joining by invitation, or added directly with a set-up link.
- [0005-first-admin.md](decisions/0005-first-admin.md): the first admin comes from a set-up link the installer prints.
- [0006-members-without-email.md](decisions/0006-members-without-email.md): members without email sign in with a username, reset by a parent. Its "no email codes" is superseded by architecture 0020.
- [0007-shared-devices.md](decisions/0007-shared-devices.md): shared devices get a short session; household devices come later.
- [0008-session-lifetimes.md](decisions/0008-session-lifetimes.md): long sessions on own devices, short on shared ones.
- [0009-roles.md](decisions/0009-roles.md): fixed roles Parent and Child, with an admin mark.
- [0010-several-admins.md](decisions/0010-several-admins.md): any number of admins, never fewer than one.
- [0011-permissions-and-item-ownership.md](decisions/0011-permissions-and-item-ownership.md): module permissions per member; items are private or shared.
- [0012-parent-manages-child.md](decisions/0012-parent-manages-child.md): a Parent manages a Child's account but never reads private items.
- [0013-profile-and-avatar.md](decisions/0013-profile-and-avatar.md): a profile with a member colour and an uploaded avatar.
- [0014-leaving-and-removing.md](decisions/0014-leaving-and-removing.md): a Parent may leave; shared items outlive a removed member.
- [0015-audit-log.md](decisions/0015-audit-log.md): an audit log of security events only, read by admins.
- [0016-mobile-app-sign-in.md](decisions/0016-mobile-app-sign-in.md): the mobile app signs in through the system browser.
- [0017-role-defaults-per-module.md](decisions/0017-role-defaults-per-module.md): Parents start with edit everywhere; a Child with view on tasks, the calendar and documents.
- [0018-tasks-parent-only-actions.md](decisions/0018-tasks-parent-only-actions.md): tasks' approval, points and rewards are three Parent-only rows of the role table.
- [0019-sign-in-rate-limits.md](decisions/0019-sign-in-rate-limits.md): the per-IP sign-in limit counts failures only, so a household signs in at once.
- [0020-profile-birthday.md](decisions/0020-profile-birthday.md): a birthday's year shows to everyone when given; a Child or a Parent sets a Child's.
- [0021-family-time-zone.md](decisions/0021-family-time-zone.md): admins set the family time zone in Settings › Family, confirmed at set-up.
- [0022-ical-feed-rate-limit.md](decisions/0022-ical-feed-rate-limit.md): the iCal feed allows 60 fetches an hour per link; wrong links block an IP.
- [0023-integration-session.md](decisions/0023-integration-session.md): an integration session has a name, its own permissions and a token; narrowed by 0031.
- [0024-server-commands-in-audit-log.md](decisions/0024-server-commands-in-audit-log.md): `reset-admin` and `setup-link` are in the audit log; other admins are alerted.
- [0025-member-time-zone.md](decisions/0025-member-time-zone.md): a member may set their own time zone in their profile; without one it is the family's.
- [0026-phone-google-account-sign-in.md](decisions/0026-phone-google-account-sign-in.md): the Play build also signs in with the phone's Google account, against one fixed audience, the publisher's Google Web client.
- [0027-confirmed-email.md](decisions/0027-confirmed-email.md): `members.email` is the confirmed email; a typed one waits until the member opens a link.
- [0028-demo-mode.md](decisions/0028-demo-mode.md): `DEMO_MODE` drops the admin second-factor rule on a separate demo server so an app store can review the app.
- [0029-facebook-and-microsoft-sign-in.md](decisions/0029-facebook-and-microsoft-sign-in.md): Facebook and Microsoft as SSO providers; Microsoft's account choice and issuer check, their email rules and a locked client ID.
- [0030-apple-sign-in.md](decisions/0030-apple-sign-in.md): Sign in with Apple; the server-signed client secret, the form-post bounce, a locked Team ID and private-relay email.
- [0031-connections.md](decisions/0031-connections.md): an integration session only reads, plus three abilities; a member's assistant acts as them, with OAuth.

## Research

- [research/not-unreachable-sign-in.md](research/not-unreachable-sign-in.md): not-unreachable's sign-in providers, sign-in paths and security measures, marked for a family.
- [research/not-unreachable-account-options.md](research/not-unreachable-account-options.md): not-unreachable's account options, invitations and admin actions, marked for a family, with the open choices.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#glossary): the glossary (member, role, Parent, Child, admin, permission).
- [modules](../modules/README.md): permissions per module, and switching modules on or off.
- Reference: not-unreachable's `docs/design/domain.md` (sign-in, second factor, SSO providers, invitations).

## Open questions

None.
