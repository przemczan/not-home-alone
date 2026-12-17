# 0020: Email goes out only when an admin has set a mail server

NotHomeAlone sends email only when an admin has set a mail server (SMTP) in
Admin Settings › Email. With none set, nothing is sent and every feature works
without email. One mail sending port and one layout serve every module.

- **Status:** agreed, 2026-12-16, in [Email foundation](/tasks/db03b4bd-483d-4f98-8538-9a8e65bdf282).
  It supersedes the "no email" lines of [notifications 0001](../../notifications/decisions/0001-notifications-domain.md)
  and [accounts 0006](../../accounts-and-access/decisions/0006-members-without-email.md).
  [Chat 0006](../../chat/decisions/0006-no-email.md) stands.

## Context

Until now there was no email: members without email are a first-class case
([accounts 0006](../../accounts-and-access/decisions/0006-members-without-email.md)),
and notifications have no email channel
([notifications 0001](../../notifications/decisions/0001-notifications-domain.md)).
Many families have a mail account they can send through, and email reaches a
person who has no app open: an invitation to an address, a link that confirms
an address, a reminder. A self-hosted server on a home line has no mail server
of its own that other servers would accept.

## Decision

- **Off by default.** Email is sent only when an admin has set a mail server
  ([installation 0024](../../installation/decisions/0024-smtp-settings.md)).
  With none set, nothing is sent and no feature needs it.
- **Three uses, no more:**
  1. the link that confirms a member's email address;
  2. an invitation that carries an email address;
  3. notifications a member opted into, per type, off by default, never chat.
- **Who gets it.** An email goes only to a confirmed email address. The one
  exception is an invitation, which goes to the address the admin typed.
- **One layout** (`EmailLayout`): a header with the family name, the body, an
  optional button, and a footer that says where the email came from and, for
  a notification, why it was sent and a link to Account › Notifications.
- **Rendered on the server,** in the recipient's language, from the same
  translations as the apps ([architecture 0012](0012-translations.md)), as
  plain text and as escaped HTML. Links are absolute, on the server's public
  origin.
- **One port** (`MailSender`) with `isSet()` and `send()`. A send fails with
  `not-set`, `connection-failed`, `authentication-failed` or `rejected`. The
  SMTP adapter uses nodemailer. Both live in `apps/server/src/platform/email/`,
  and modules get the sender and the layout through `ModulePlatform.email`
  ([0004](0004-module-layers.md)).
- **A send never throws.** It returns the failure, and the caller decides
  whether it matters: a test email shows it, an invitation says the email
  didn't go, a reminder just logs. The adapter logs the mail server's answer
  with the recipient's address left out.
- **Still no self-service password reset.** An admin resets a password
  ([accounts 0006](../../accounts-and-access/decisions/0006-members-without-email.md)).
  A reset by email would make anyone who can read a member's mailbox able to
  take the account over.
- **Follow-ups** (a confirmed account email, invitations by email,
  notifications by email) each add their own ADR in their domain for the
  details.

## Reasons

- Families without a mail account lose nothing; those with one gain reach.
- One port keeps the choice of server out of the modules and makes sends easy
  to fake in tests.
- One layout keeps every email looking the same and states why it came.
- Sending only to confirmed addresses stops anyone from using the server to
  mail a stranger, apart from the one invitation an admin writes by hand.

## Alternatives rejected

- **A hosted email API (a provider's key in the settings):** ties the family
  to a company and sends every member's address to it.
- **Email always required:** breaks the members without email and the install
  that has no mail server.
- **Email for sign-in codes and password reset:** the takeover path above.
