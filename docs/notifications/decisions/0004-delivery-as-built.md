# 0004: Delivery as built

In-app notifications and their delivery service are built. Rows store
translation keys, not text; delivery filters recipients in fixed steps and
sends each channel through a gate; the list hides what the member may not see
now; notifications are kept 90 days.

- **Status:** agreed, 2026-12-13, in [In-app notifications and the delivery service](/tasks/5feb111c-df9c-4a93-a42c-b2a7b7b37a1c).

## Context

[0001](0001-notifications-domain.md) made notifications a platform domain with
an in-app list and web push. [0003](0003-quiet-hours-and-settings.md) decided
settings per type and quiet hours, which come in a later Task. This one builds
the in-app list and the service every channel will share, so web push, reminders
and settings can come after it without changing the modules.

## Decision

**A type is declared** by a module in its definition, or by the platform:

- `name` in kebab-case, `titleKey`, optional `bodyKey`, and `audience`
  (`members` or `admins`), and optionally `itemVisibleTo(itemId, member)`.
- The full type is `<moduleKey>.<name>`; a platform type is its name alone.
- The keys are in the module's namespace, or in `notifications` for the
  platform.
- The registry refuses to start the server for a name that isn't kebab-case, a
  full type declared twice, or an `admins` type from a module.
- `platformNotificationTypes` is empty for now.

**Keys, not text.** A row stores the namespace, the title key, the body key and
the params as JSON. The web renders `t(titleKey, { ...params, ns: namespace })`.
Web push, in the next Task, renders the same keys on the server in the
member's language.

**Delivery steps:**

1. Look up the type. An unknown type throws, as a bug, and so does a link that
   isn't an app path.
2. Resolve the recipients through the `NotificationRecipients` port, which the
   server fills from accounts: removed members are dropped, and the language is
   the member's, or the instance's default. An `admins` type keeps admins only.
3. For a module's type, keep the members for whom the live-updates `mayReach`
   passes: module on, permission not none
   ([live-updates 0003](../../live-updates/decisions/0003-permission-filter.md)).
   A platform type skips this.
4. With an item id and a declared `itemVisibleTo`, keep those who pass.
5. Make one `DeliveredNotification` per recipient. Its id is shared by every
   channel.
6. Send each channel the batch its gate allows. A channel or gate that fails is
   logged and never breaks the others or the caller.

**Channels and gate.** `NotificationChannel`s are a list, in order; the in-app
channel is the first. The `NotificationGate`, asked for each recipient and
channel, defaults to `allowEveryChannel`; settings and quiet hours replace it
later. The in-app channel stores the batch, then publishes `notifications-changed`.

**Read-time filter.** The list and the unread count show the platform's rows
and those of modules the caller may see now: on, and not none
([modules 0003](../../modules/decisions/0003-switching-at-run-time.md),
[0009](../../modules/decisions/0009-none-hides-the-module.md)). It is worked out
on each request. The rows are kept and come back with the module. The store
takes the keys of the modules shown, not the hidden ones, so rows of a module
that is no longer installed are left out too. Marking all read takes the same
keys, so a hidden module's notifications stay unread until they show again.

**Withdrawal.** `withdraw({ moduleKey, itemId, memberIds? })` deletes an item's
notifications when it is deleted or made private, and tells the affected
members.

**Live event.** `notifications-changed` has no fields. It goes only to the
affected members, on delivery, read, read all and withdraw, so their other tabs
and devices update. The web app invalidates `["notifications"]` on it, and on
`module-switched` and `permissions-changed`.

**Retention.** An hourly chore deletes notifications older than 90 days
(`NOTIFICATION_RETENTION_DAYS`), read or not.

**Deleting with a member or a module.**

- `MemberRemoval` calls `notifications.deleteMemberData` in the removal's
  transaction. Later Tasks extend it for their own rows.
- `ModuleDataDeletion.delete(moduleKey)` runs the module's `deleteData` and the
  platform's `deleteForModule` in one transaction. It has no caller yet.
- Modules never touch notification rows themselves.

**Disabled members** still get in-app notifications, to read once they are
enabled again. The `disabled` flag is there for channels such as push.

**Routes**, all `access: "member"` and on the caller's own rows:

- `GET /api/v1/notifications?cursor=`: 30 a page, cursor on `(created_at, id)`;
- `GET /api/v1/notifications/unread-count`;
- `PUT /api/v1/notifications/:notificationId/read`: 404 for another member's
  id;
- `PUT /api/v1/notifications/read` with `{ until }`.

**The web.** The bell sits in the header before the avatar menu, for signed-in
members, with the unread count capped at "99+". The page lists newest first.
Choosing a row marks it read and opens its link, checked as an app path. "Mark
all as read" sends the newest `createdAt` shown as `until`.

## Reasons

- Keys let each reader see their own language, and a corrected translation
  reaches old rows. Rendered text would be fixed at send time in one language.
- One delivery path means a module writes one `notify` call, and web push,
  quiet hours and settings are added in the channel list and the gate.
- Filtering at read time, not at delete, means switching a module off, or
  setting permission none, loses nothing.
- Withdrawing keeps a private or deleted item's title out of other members'
  lists.
- 90 days keeps the table small, and an older notification is stale. An unread
  one past 90 days is no longer wanted either.

## Alternatives rejected

- **Rendered text in the row:** one language per row, and a typo stays.
- **Deleting a module's rows when it is switched off or hidden:** they would not
  come back.
- **Keeping unread notifications past 90 days:** the list would never empty
  for a member who doesn't open it.
- **No gate until settings exist:** each channel would need its own checks added
  later.
