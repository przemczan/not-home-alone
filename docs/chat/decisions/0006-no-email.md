# 0006: No email for chat; in-app and web push only

Chat tells a member of a new message in the app and by web push only, never
by email.

- **Status:** agreed, 2026-12-12, in [Grilling: chat details](/tasks/6c086c4d-7923-46ac-bada-5e570e92bbc6).

## Context

Notifications in the app and by web push are decided
([product 0011](../../product/decisions/0011-across-modules.md)). SMTP is
optional, used for invitations when set
([accounts 0004](../../accounts-and-access/decisions/0004-joining.md)), and
email is optional for every member
([accounts 0006](../../accounts-and-access/decisions/0006-members-without-email.md)).

## Decision

- Chat notifies in the app and by web push only.
- No email per message, per mention, or as a digest.

## Reasons

- SMTP is optional and many members, children above all, have no email.
- Web push already reaches a member while the app is closed.
- Email copies family messages to an outside mail provider.

## Alternatives rejected

- **A daily digest of unread messages by email, for members who turn it
  on:** a second channel to build and set up, for few members.
- **An email per message or mention:** floods the inbox and copies every
  message out of the family's server.
