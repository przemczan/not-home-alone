# Notifications spec

How a member is told of something when it happens or when a reminder is due:
the in-app list, web push, settings per type, quiet hours and reminders. Open
questions are in the [README](README.md#open-questions).

## The domain

- A platform part beside [live-updates](../live-updates/spec.md), not a
  module ([0001](decisions/0001-notifications-domain.md)). The socket keeps
  open screens up to date; notifications reach a member whose app is closed.
- Each module declares its notification types
  ([modules spec](../modules/spec.md#the-module-contract)); the platform
  declares its own, such as the admin alerts.
- A notification reaches a member only if they may see its item, as for live
  events ([live-updates 0003](../live-updates/decisions/0003-permission-filter.md)).
  A switched-off module's notifications don't go out
  ([modules 0003](../modules/decisions/0003-switching-at-run-time.md)), and
  permission none hides them ([modules 0009](../modules/decisions/0009-none-hides-the-module.md)).

## Channels

From [0001](decisions/0001-notifications-domain.md):

- **In the app:** a notification list per member, with unread ones marked.
- **Web push:** VAPID, a subscription per device; the encrypted payload
  carries the notification's short text.
- **Later:** the native mobile app's push, as another channel.
- **No email** now ([chat 0006](../chat/decisions/0006-no-email.md) for chat).

## Settings and quiet hours

From [0003](decisions/0003-quiet-hours-and-settings.md):

- For each notification type, each member switches in-app and push on or
  off.
- Each member sets quiet hours, off by default, in their own time zone.
  During them nothing is pushed; the notification lands in the in-app list,
  unread, and isn't pushed later.
- Admin alerts follow the admin's quiet hours and settings like any other
  type.

## Reminders

From [0002](decisions/0002-reminder-scheduling.md); who gets which reminder is
each module's own ([tasks](../tasks/spec.md#reminders),
[calendar](../calendar/spec.md#reminders)).

- The module works out each reminder's moment in UTC (the calendar from the
  event's real time and zone, a task reminder from the member's time zone) and
  stores it in the reminders table: member, notification type, item, moment.
- One timer in the server process wakes at the next due reminder, and checks
  every minute.
- A change to a task or event replaces its rows in the same transaction.
- Repeating tasks and events, and birthdays, store only the next
  occurrence's reminders; the next is stored when one fires.
- When it fires, the member's view on the item is checked again; an item
  made private or deleted since is skipped, and so is a switched-off module's
  reminder.
- After a restart, reminders up to 15 minutes late are sent; older ones are
  dropped.

## Admin alerts

- Platform notification types for admins only
  ([0001](decisions/0001-notifications-domain.md)), delivered like any
  other type; when each fires is installation's
  ([updates and backups](../installation/updates-and-backups.md#alerts-to-admins)):
  - **Backup failed:** a failed daily snapshot or copy off the server, once
    per failed day ([installation 0016](../installation/decisions/0016-backup-alerts.md));
  - **Backups work again:** the next daily backup after a failure succeeded;
  - **Free space low:** under twice the upload reserve, and again under it
    ([installation 0017](../installation/decisions/0017-free-space-alert.md)).
- An admin reset from the server by `reset-admin` reaches every other admin
  as a platform notification type
  ([accounts 0024](../accounts-and-access/decisions/0024-server-commands-in-audit-log.md)).
