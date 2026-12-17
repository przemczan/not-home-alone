# 0001: Notifications are a platform domain of their own

A notifications domain, beside live-updates, holds the in-app notification
list, web push, each member's settings, quiet hours, scheduled reminders, and
later the mobile app's push. ~~There is no email channel now.~~ Email is a channel
now ([0009](0009-email-channel.md),
[architecture 0020](../../architecture/decisions/0020-email.md)).

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c). The "no email" part is superseded by [architecture 0020](../../architecture/decisions/0020-email.md), 2026-12-16, and built as [0009](0009-email-channel.md), 2026-12-17.

## Context

Notifications come in the app and by web push, with settings per type and
quiet hours ([product 0011](../../product/decisions/0011-across-modules.md)).
Each module declares its notification types
([modules spec](../../modules/spec.md#the-module-contract)). Web push is
separate from the live-updates socket
([live-updates 0001](../../live-updates/decisions/0001-websocket-with-replay.md)).
Tasks and the calendar have reminders
([tasks 0006](../../tasks/decisions/0006-reminders.md),
[calendar 0005](../../calendar/decisions/0005-reminders.md)); chat sends no
email ([chat 0006](../../chat/decisions/0006-no-email.md)). Installation asks
how an admin hears of a failed backup or low free space
([installation](../../installation/README.md#open-questions)).

## Decision

- **A notifications domain,** a platform part beside live-updates, holds:
  - the in-app notification list;
  - web push: VAPID, a subscription per device, the encrypted payload
    carrying the notification's short text;
  - each member's settings per notification type, and quiet hours
    ([0003](0003-quiet-hours-and-settings.md));
  - scheduled reminders ([0002](0002-reminder-scheduling.md));
  - later, the mobile app's push, as another channel.
- ~~**No email channel** now.~~ Superseded by [architecture 0020](../../architecture/decisions/0020-email.md)
  and built as [0009](0009-email-channel.md): email is possible once an admin
  sets a mail server, and notifications by email are opt-in, per type.
- **Admin alerts** (a failed backup, low free space) go through it to admins
  as notification types of the platform. Installation decides when they fire.

## Reasons

- Notifications have their own settings, schedule and channels; the socket
  has none of these.
- One home keeps the per-type settings and quiet hours in one place for
  every module.
- The web push payload is encrypted end to end, so the push service can't
  read the text.

## Alternatives rejected

- **Inside live-updates, the socket and web push in one domain:** mixes a
  transport for open screens with settings, schedules and channels.
- **Each module sends its own push:** quiet hours and settings repeated in
  five places.
