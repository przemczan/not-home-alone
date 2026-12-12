# Accounts and access

How members sign in, what account options they have, and what each member may
see and do through roles and permissions.

- [spec.md](spec.md): sign-in, sessions, joining, roles and permissions, item ownership, account options and the audit log.

## Decisions

- [0001-sign-in-methods.md](decisions/0001-sign-in-methods.md): every member may sign in with SSO, a password or a passkey.
- [0002-sso-providers.md](decisions/0002-sso-providers.md): Google, GitHub and generic OIDC as SSO providers.
- [0003-second-factor-and-passkeys.md](decisions/0003-second-factor-and-passkeys.md): a second factor for admins, passkeys for every member.
- [0004-joining.md](decisions/0004-joining.md): joining by invitation, or added directly with a set-up link.
- [0005-first-admin.md](decisions/0005-first-admin.md): the first admin comes from a set-up link the installer prints.
- [0006-members-without-email.md](decisions/0006-members-without-email.md): members without email sign in with a username, reset by a parent.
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

## Research

- [research/not-unreachable-sign-in.md](research/not-unreachable-sign-in.md): not-unreachable's sign-in providers, sign-in paths and security measures, marked for a family.
- [research/not-unreachable-account-options.md](research/not-unreachable-account-options.md): not-unreachable's account options, invitations and admin actions, marked for a family, with the open choices.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#glossary): the glossary (member, role, Parent, Child, admin, permission).
- [modules](../modules/README.md): permissions per module, and switching modules on or off.
- Reference: not-unreachable's `docs/design/domain.md` (sign-in, second factor, SSO providers, invitations).

## Open questions

- Which module permission (edit, view or none) does each role start with, per module, such as a Child with view only on the Calendar ([0009](decisions/0009-roles.md))? (Grilling, with [modules](../modules/README.md))
- Which tasks actions go in the role table for Parents only: approving or sending back a Child's task, undoing an approval, setting a task's points, adding or taking away points by hand, managing rewards, and marking a Child's reward given or turning it down ([tasks 0003](../tasks/decisions/0003-approval-and-points.md), [tasks 0004](../tasks/decisions/0004-rewards.md))? Asked from [tasks](../tasks/README.md). (Grilling)
- Does a Child start with view or edit on tasks? With view they still do their own tasks, take "anyone" tasks and comment ([tasks 0008](../tasks/decisions/0008-edit-and-delete.md)). Asked from [tasks](../tasks/README.md). (Grilling)
- How do per-IP sign-in rate limits, carried over from not-unreachable, let several members of a household behind one router sign in at once ([0001](decisions/0001-sign-in-methods.md))? (Task)
- The profile gets an optional birthday, day and month with an optional year, whose day and month every member sees ([calendar 0001](../calendar/decisions/0001-birthdays.md)): does the year show to other members, and who sets a Child's birthday? Asked from [calendar](../calendar/README.md). (Grilling)
- Where is the family time zone set, and by whom: a family setting, by default the server's at install, used by the calendar and tasks' due times ([calendar 0004](../calendar/decisions/0004-time-zones.md))? Asked from [calendar](../calendar/README.md). (Grilling)
- What rate limit guards the calendar's iCal feed, the only calendar read with no session, whose secret is in its link ([calendar 0003](../calendar/decisions/0003-feed-secret-link.md))? Asked from [calendar](../calendar/README.md). (Grilling)
- What is an integration session, for Home Assistant or a script later ([architecture 0018](../architecture/decisions/0018-webhooks-and-home-assistant-later.md)): who creates it, what it may reach, and how it is revoked? Asked from [architecture](../architecture/README.md). (Grilling)
- Does an admin reset by `sudo nothomealone reset-admin` ([installation 0011](../installation/decisions/0011-admin-commands.md)) show in the audit log ([0015](decisions/0015-audit-log.md))? (Grilling)
