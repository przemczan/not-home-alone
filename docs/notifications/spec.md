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
- Built as in [0004](decisions/0004-delivery-as-built.md).

### A notification type

From [0004](decisions/0004-delivery-as-built.md):

- A type is declared with a `name` in kebab-case, a `titleKey`, an optional
  `bodyKey` and an `audience`: `members` or `admins`.
- The full type is `<moduleKey>.<name>`. A platform type is its name alone.
- The keys are in the module's own namespace. The platform's are in the
  `notifications` namespace.
- Only the platform may declare an `admins` type.
- A type may give `itemVisibleTo(itemId, member)`, for items only some members
  may see, such as a private item.
- The registry checks every type when the server starts, and the server
  refuses to start on a name that isn't kebab-case, a full type declared
  twice, or an `admins` type from a module.
- The platform's own list, `platformNotificationTypes`, is empty until the
  admin alerts are built.

### Keys stored, not text

- A notification row stores the namespace, the title key, the body key and the
  params as JSON, never rendered text.
- Each reader sees it in their own language, and a fixed translation reaches
  old rows too.
- The web renders `t(titleKey, { ...params, ns: namespace })`. Web push renders
  the same keys on the server, in the member's language.

## Delivery

A module asks the platform to send a notification with `notify`. It gives the
type, the members, the item's id, the params and an app path as the link. The
platform then:

1. Looks up the type. A type nobody declared throws, as a bug, and so does a
   link that isn't an app path.
2. Finds the recipients. A removed member is never one. The language is the
   member's, or the instance's default. An `admins` type keeps admins only.
3. For a module's type, keeps the members for whom the live-updates filter
   passes: the module is on and their permission isn't none
   ([live-updates 0003](../live-updates/decisions/0003-permission-filter.md)).
   A platform type skips this.
4. With an item id and a type that gives `itemVisibleTo`, keeps those who pass.
5. Makes one notification per recipient. Its id is the same in every channel.
6. Sends each channel the batch its gate allows.

A channel or gate that fails is logged. It never breaks the other channels or
the caller.

- **Channels:** the platform has a list of `NotificationChannel`s. The in-app
  list is the first; web push is added to the list later.
- **Gate:** a `NotificationGate` is asked for each recipient and channel. Until
  members have settings and quiet hours, the gate allows every channel.
- **Disabled members** still get their in-app notifications, to read once they
  are enabled again. The flag is there for channels such as push.

## Channels

From [0001](decisions/0001-notifications-domain.md):

- **In the app:** a notification list per member, with unread ones marked.
- **Web push:** VAPID, a subscription per device; the encrypted payload
  carries the notification's short text.
- **Later:** the native mobile app's push, as another channel.
- **No email** now ([chat 0006](../chat/decisions/0006-no-email.md) for chat).

### In the app

From [0004](decisions/0004-delivery-as-built.md):

- The in-app channel stores the notifications, then publishes the
  `notifications-changed` live event to the recipients
  ([live-updates](../live-updates/spec.md#who-gets-an-event)).
- Four member routes, each on the caller's own rows only:
  - `GET /api/v1/notifications?cursor=`: newest first, 30 a page, the cursor
    on created time and id;
  - `GET /api/v1/notifications/unread-count`;
  - `PUT /api/v1/notifications/:notificationId/read`: 404 for another
    member's id;
  - `PUT /api/v1/notifications/read` with `{ until }`: marks every unread
    notification sent at or before `until`.
- Reading, and marking all read, publish `notifications-changed` to the
  member, so their other tabs and devices update.
- **The bell** in the header shows the unread count
  ([design system](../design-system/spec.md#header)) and opens the
  Notifications page.
- **The page** lists the notifications newest first, with each one's time.
  An unread one has a dot and a bold title. Choosing a row marks it read and
  opens its link, once it is checked as an app path. "Mark all as read" sends
  the newest time shown as `until`, so a notification that arrived since stays
  unread. "Load more" fetches the next page. With none, the page says so.
- The web app refetches the list and the count on `notifications-changed`,
  `module-switched` and `permissions-changed`.

### What the list shows

- The list and the unread count show the platform's notifications and those of
  the modules the caller may see now: on, and permission not none
  ([modules 0003](../modules/decisions/0003-switching-at-run-time.md),
  [0009](../modules/decisions/0009-none-hides-the-module.md)).
- This is worked out on each request. The other rows are kept, and come back
  when the module is switched on or the permission is raised. Rows of a module
  that is no longer installed stay out.
- "Mark all as read" marks only the rows the list shows. A hidden module's
  notifications stay unread, as the member hasn't seen them.

### Withdrawing

- A module calls `withdraw` with its key, an item id and, optionally, some
  members, when the item is deleted or made private.
- It deletes the item's notifications, and tells the affected members with
  `notifications-changed`.

### Keeping and deleting

- A notification is kept 90 days, read or not. An hourly chore, "old
  notifications", deletes the older ones.
- Removing a member deletes their notifications, in the removal's transaction
  ([modules 0013](../modules/decisions/0013-module-contract-as-built.md)).
- Deleting a module's data deletes its notifications in the same transaction.
  Modules never touch notification rows.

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

From [0002](decisions/0002-reminder-scheduling.md), as built in
[0006](decisions/0006-reminders-as-built.md); who gets which reminder is each
module's own ([tasks](../tasks/spec.md#reminders),
[calendar](../calendar/spec.md#reminders)).

- The module works out each reminder's moment in UTC (the calendar from the
  event's real time and zone, a task reminder from the member's time zone) and
  stores it in the reminders table: member, notification type, item, moment,
  and the notification's params and link.
- **The port.** A module writes through `ModulePlatform.reminders`, in its own
  transaction, so the rows roll back with its change:
  - `replaceForItem(tx, { moduleKey, itemId, memberIds?, reminders })`
    deletes the item's rows, or only those of `memberIds`, then stores the new
    ones.
  - `removeForItem(tx, { moduleKey, itemId, memberIds? })` deletes them, such
    as in the item's delete transaction.
  - `replaceForItem` refuses a type that is unknown, another module's, or for
    admins.
- One timer in the server process wakes at the next due reminder, checks
  every minute in any case, and wakes early when an earlier reminder is
  written.
- **Repeats.** Repeating tasks and events, and birthdays, store only the next
  occurrence's reminders. The type's `nextReminders` hook answers them, each
  after a given moment, once the member's last stored reminder of the item
  fires, is skipped or is dropped.
- When it fires, the reminder goes through the same delivery as every
  notification, so the member's view on the item is checked again: an item
  made private or deleted since is skipped, and so is a switched-off module's
  reminder or one of a member with permission none. A skipped reminder isn't
  caught up later; the next occurrence is still stored.
- **At most once.** The row is deleted, and the next occurrence stored, before
  the reminder is sent: a crash in between loses that one reminder and never
  sends it twice.
- **15 minutes, at all times.** A reminder up to 15 minutes late is sent; a
  later one is dropped and counted in the log. After a restart this drops
  what the outage left behind; while the server runs, only a stall makes one
  that late.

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
