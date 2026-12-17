# 0009: Email is the third channel

Email joins the in-app list and push as a notification channel: off by default
per type, sent only to a confirmed address while a mail server is set, held
back by quiet hours, never for chat.

- **Status:** agreed, 2026-12-17, in [Notifications by email](/tasks/bf83d6b2-557c-4f0b-be14-fabd8b03c12d). Supersedes the "No email channel" line of [0001](0001-notifications-domain.md).

## Context

[0001](0001-notifications-domain.md) left email out;
[architecture 0020](../../architecture/decisions/0020-email.md) made it
possible once an admin sets a mail server, with notifications opt-in per type.
[Accounts 0027](../../accounts-and-access/decisions/0027-confirmed-email.md)
confirms an address before it is used. Chat sends no email
([chat 0006](../../chat/decisions/0006-no-email.md)).
[0003](0003-quiet-hours-and-settings.md) and
[0007](0007-settings-as-built.md) decided and built the switches per type and
quiet hours for in-app and push; [0005](0005-web-push.md) built the push
queue.

## Decision

**A third channel, key `email`,** next to in-app and push.

- Each type has an email switch, **off by default**.
- A type declares `offersEmail`, true when left out. Chat's types declare
  `offersEmail: false` and offer none, so
  [chat 0006](../../chat/decisions/0006-no-email.md) stays as it is.

**Who gets one.** An email goes only to the member's confirmed email
([accounts 0027](../../accounts-and-access/decisions/0027-confirmed-email.md)),
only while a mail server (SMTP) is set
([architecture 0020](../../architecture/decisions/0020-email.md)), and never to
a disabled member.

**Quiet hours drop it,** as they drop push: an email held back by quiet hours
is never sent later.

**Sending.** One email per notification, on a bounded in-process queue.

- It runs 2 at a time and holds at most 500 waiting; once full, the oldest
  waiting email is dropped.
- It is sent after delivery, so it never delays the in-app list, push or the
  caller.
- It is never retried.
- A failure is logged at warn with the notification id, type and reason, never
  the address.
- The push queue and the email queue share one implementation, `SendQueue`.

**The message** is rendered on the server in the member's language, with the
shared email layout.

- The notification's title is the subject, cut to 200 characters; its body is
  the paragraph.
- The button "Open in NotHomeAlone" is the item's absolute link on the
  instance's origin, `/notifications` when it has none.
- The footer says the member gets the email because email is on for that type,
  and links to `/account/notifications`.
- The texts come from the renderer push uses, `NotificationTextRenderer`.

**Settings API.** Each type answers `email` and `emailOffered`; the settings
answer `emailAvailability`:

- `email-not-set`, checked first: no mail server is set;
- `no-confirmed-email`: the member has no confirmed address;
- `available`.

The change body's `email` is optional: left out, the stored value is kept, so
older mobile apps that send only `{ inApp, push }` keep the member's choice.

- Turning email on for a type that offers none is 400 `validation-failed`.
- Turning it on while unavailable is 409 `notification-email-unavailable`,
  with the reason in `reasons`.
- A stored "on" stays while email is unavailable and applies again once it is
  available.

**The `reset-admin` command's alerts are emailed too.** Its own process builds
the same channels with `createNotificationChannels` and waits for the email
queue before it exits, as it does for push.

**Storage.** `notification_type_settings.email`, default 0 (migration 0053). A
row is deleted only when all three switches are at their defaults: in-app on,
push on, email off.

## Reasons

- Email is a copy outside the app, to a provider the family may not want in
  every case, so it is opt-in per type and never for chat.
- One gate and one settings row per type keep email beside the other channels,
  in the server and in server commands.
- A queue after delivery keeps a slow mail server from holding up the list,
  push or an API answer; the same code as push keeps one behaviour to test.
- The in-app list holds every notification, so a dropped or failed email loses
  nothing, and a late email would mislead.
- A stored "on" that waits is simpler than clearing choices whenever the mail
  server or an address changes.

## Alternatives rejected

- **A digest or batching:** more state and a schedule to build and test; not
  needed to start. Rejected for now.
- **Retrying a failed email:** the in-app list still holds the notification,
  and a late email misleads. The same reasoning as
  [0005](0005-web-push.md) for push.
- **Sending an email held back by quiet hours later:** the same reasoning as
  [0003](0003-quiet-hours-and-settings.md) for push.
- **Email on by default:** the family hasn't asked for it, and a new mail
  server would suddenly mail everyone.
- **Clearing the stored choice while email is unavailable:** a mail server set
  again would find every member's switches lost.
