# Accounts and access spec

How members join and sign in, what roles and permissions they hold, which
account options they have, and what the audit log records. Each fact links its
ADR; the open questions are in the [README](README.md#open-questions).

## Sign-in

- **Sign-in methods** ([0001](decisions/0001-sign-in-methods.md)): any member
  may sign in with a linked SSO sign-in, a username and password, or a
  passkey, and may have several; the last one can't be removed. Passwords
  follow not-unreachable's rules (12 characters, breached-password list,
  argon2id, rate limits).
- **SSO providers** ([0002](decisions/0002-sso-providers.md)): Google, GitHub
  and generic OIDC, set up by an admin; only enabled ones show on the sign-in
  page. A sign-in matches on (issuer, subject), never by email.
- **Second factor** ([0003](decisions/0003-second-factor-and-passkeys.md)):
  required for admins (authenticator app or passkey, plus 10 recovery codes),
  optional for everyone else. A passkey always asks for user verification, so
  it signs in on its own and meets the admin's rule.
- **Mobile app** ([0016](decisions/0016-mobile-app-sign-in.md)): signs in
  through the system browser with PKCE, gets a one-time code through a verified app
  link (single use, about 60 s) and swaps it for its bearer token
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
- No public sign-up, no email codes, no self-service password reset.

## Sessions

- Server-side, one model for browsers and apps
  ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
- **Lifetimes** ([0008](decisions/0008-session-lifetimes.md)), the same for
  every role, changeable by admins:

| Device | Ends after unused | Ends at most after |
|---|---|---|
| Own device (web or app) | 30 days | 180 days |
| Shared device | 1 hour | 12 hours |

- **Shared device** ([0007](decisions/0007-shared-devices.md)): each member
  signs in as themselves and picks **This is a shared device**. A device
  signed in as the household comes later, with the Kitchen screen.
- **Recent sign-in** ([0008](decisions/0008-session-lifetimes.md)): within the
  last 10 minutes, needed to change a password, email, sign-in methods or
  second factors, and for admin changes.

## Joining

- **First admin** ([0005](decisions/0005-first-admin.md)): the installer
  prints a one-time **set-up link** (1 hour); that person sets a username,
  display name and password, enrols a second factor and saves recovery codes.
  A server command prints a new link, and is the last resort for a locked-out
  only admin.
- **Invitation** ([0004](decisions/0004-joining.md)): made by an admin, with
  the role preset; a link to copy or an email when SMTP is set; single use,
  7 days by default, revocable.
- **Added directly** ([0004](decisions/0004-joining.md)): an admin, or a
  Parent for a Child, creates the account and hands over a one-time set-up
  link in person.

## Members without email

- Email is optional for every member
  ([0006](decisions/0006-members-without-email.md)).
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
  defaults. What each role starts with is open.

What each role may do beyond its module permissions (Admin is a Parent marked
admin):

| Action | Child | Parent | Admin |
|---|---|---|---|
| See and edit shared items, as the module permission allows | yes | yes | yes |
| Delete their own items | yes | yes | yes |
| Delete another member's shared item | no | yes | yes |
| Read another member's private items | no | no | no |
| Approve a finished chore ([product 0009](../product/decisions/0009-tasks-scope.md)) | no | yes | yes |
| Add a Child directly; manage a Child's account | no | yes | yes |
| Invite a member | no | no | yes |
| Manage a Parent's account; mark or unmark an admin | no | no | yes |
| Delete their own account | no | yes | yes, unless the last admin |
| Set up sign-in providers, session lifetimes, audit log retention | no | no | yes |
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
  username, unique, changeable; optional email; language; **member colour**.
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

[0014](decisions/0014-leaving-and-removing.md): private items and private
files are deleted; shared items, chat messages with their files, and history
stay under the member's display name marked **removed**. Sessions, sign-in
methods, invitations and set-up links end.

## Audit log

[0015](decisions/0015-audit-log.md):

- Records security events only: sign-ins and failures, sessions, second
  factors, passwords, invitations and set-up links, members, roles, admin
  marks and permissions, sign-in providers, module switches, settings. Never
  what members do in modules, never a secret.
- Admins read it with filters; each member sees their own sign-ins and
  sessions.
- Kept 365 days by default, changeable by admins.
