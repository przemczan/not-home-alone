# 0004: Joining by invitation, or added directly with a set-up link

An adult joins through an admin's invitation; a member without email is added
directly by an admin or a Parent and gets a one-time set-up link in person.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

Sign-up is closed and members join by invitation
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
not-unreachable's invitations are single-use links an invitee accepts through
an SSO provider
([account options research](../research/not-unreachable-account-options.md#invitations)).
A young child can't accept one alone.

## Decision

- **Invitation.** Only an admin invites. An invitation presets the role
  ([0009](0009-roles.md)), may carry an email, and is a link to copy or, when
  SMTP is set, an email. It is single use, expires (7 days by default; 1, 7 or
  30) and can be revoked. The invitee picks a username and display name and
  sets up a sign-in method ([0001](0001-sign-in-methods.md)).
- **Email.** An admin may give an email (trimmed, lowercased, kept on the
  invitation) and a language (English or Polish; none means the instance's
  default). When SMTP is set ([email foundation](../../architecture/decisions/0020-email.md))
  the invitation is also sent to that address, with the same link, in that
  language. Without SMTP it stays a link to copy, the email is still kept and
  the admin is told no mail server is set up. A failed send is shown with its
  reason and never blocks the invitation. **Send again** issues a new link and
  the old one stops working, because only the link's hash is stored; it needs
  SMTP and an open invitation with an email. The address is not matched
  against members' emails: the invitee picks their own sign-in method. The
  audit log records each send as `invitation.emailed`, never the address or
  the link.
- **Added directly.** For a member without email, an admin creates the
  account, or any Parent does for a Child, and gets a **set-up link**:
  single use, short-lived, handed over in person, where the member sets a
  password or a passkey ([0006](0006-members-without-email.md)).
- There is no public sign-up.

## Reasons

- Adults accept on their own device with their own provider, as in
  not-unreachable.
- A Parent can set up their own child without waiting for an admin.

## Alternatives rejected

- **Invitation link only, a parent accepting on the child's device:** clumsy,
  and the child still needs an email-free sign-in.
- **An admin adds every member directly:** adults would get a password or link
  from someone else instead of linking their own sign-in.
