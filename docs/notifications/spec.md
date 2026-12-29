# Notifications spec

How a member is told of something when it happens or when a reminder is due:
the in-app list, web push, email, settings per type, quiet hours and reminders. Open
questions are in the [README](README.md#open-questions).

## The domain

- A platform part beside [live-updates](../live-updates/spec.md), not a
  module ([0001](decisions/0001-notifications-domain.md)). The socket keeps
  open screens up to date; notifications reach a member whose app is closed.
- Each module declares its notification types
  ([modules spec](../modules/spec.md#the-module-contract)); the platform
  declares its own, such as the admin alerts,
  [Assistant connected](#assistant-connected) and
  [Messages from connections](#messages-from-connections).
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
- A type may set `offersEmail`, true when left out. With `false`, as chat's
  types do, it has no email switch and email can't be turned on for it
  ([0009](decisions/0009-email-channel.md)).
- The full type is `<moduleKey>.<name>`. A platform type is its name alone.
- The keys are in the module's own namespace. The platform's are in the
  `notifications` namespace.
- Only the platform may declare an `admins` type.
- A type may give `itemVisibleTo(itemId, member)`, for items only some members
  may see, such as a private item.
- The registry checks every type when the server starts, and the server
  refuses to start on a name that isn't kebab-case, a full type declared
  twice, or an `admins` type from a module.
- The platform's own list, `platformNotificationTypes`, holds the
  [admin alerts](#admin-alerts).
- A type whose params give `context` has its texts as i18next context
  variants, such as `body_reserve`; a key without the variant is the
  fallback.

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
  list is the first; web push comes after it (see [Web push](#web-push)),
  then email (see [Email](#email)).
- **Gate:** a `NotificationGate` is asked for each recipient and channel; it
  applies the member's settings and quiet hours
  ([Settings and quiet hours](#settings-and-quiet-hours)).
- **Disabled members** still get their in-app notifications, to read once they
  are enabled again. The flag is there for channels such as push.

## Channels

From [0001](decisions/0001-notifications-domain.md):

- **In the app:** a notification list per member, with unread ones marked.
- **Web push:** VAPID, a subscription per device; the encrypted payload
  carries the notification's short text
  ([web push](#web-push)).
- **The mobile app's push:** web push to UnifiedPush endpoints, through the
  same channel, with an APNs relay for iOS later
  ([0008](decisions/0008-mobile-app-push.md)). It is built for
  Android ([the mobile app's push](#the-mobile-apps-push)); the iOS app has no
  push until the relay is built.
- **Email** only when an admin has set a mail server, and then only for types a
  member opted into, never chat
  ([0009](decisions/0009-email-channel.md),
  [architecture 0020](../architecture/decisions/0020-email.md),
  [chat 0006](../chat/decisions/0006-no-email.md)); see [Email](#email).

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

### Web push

From [0005](decisions/0005-web-push.md):

- **The key pair** is derived from `secret.key` and stored nowhere, so a
  restore keeps it. A new `secret.key` makes devices subscribe again.
- **One subscription per device, which is per session.** It ends with its
  session, and with its member's removal. An hourly chore deletes any left
  behind. Push is not offered on a shared device
  ([accounts 0007](../accounts-and-access/decisions/0007-shared-devices.md)).
- **Only known push services.** A browser's endpoint must be https on
  Google's, Mozilla's, Apple's or Windows' push host, else 422
  `push-service-not-allowed`. The mobile app's endpoints follow
  [their own rule](#the-mobile-apps-push).
- **Delivery.** The channel queues each push and returns at once, for every
  device of every enabled recipient. The text is rendered on the server in the
  recipient's language: title up to 120 characters, body up to 240. A push
  lives 6 hours, is sent with high urgency and isn't retried; a push service
  that says the subscription is gone (404 or 410) has it deleted.
- **Sending** connects only to the addresses that were checked, keeping the host
  name for TLS and `Host`. It follows no redirect (a 3xx counts as failed), gives
  up after 10 seconds and never reads the response's body.
- **One notification per item** on the device: a newer push about the same item
  replaces the older, and its `Topic` lets the push service replace one still
  waiting ([push payload](#push-payload)).
- **On the device,** the service worker shows each push. Tapping it marks the
  notification read and opens its link, if it is an app path.
- **Routes:** `GET /api/v1/notifications/push`, and `PUT` and `DELETE` on
  `/api/v1/notifications/push/subscription`.
- **The page:** Account › Notifications, section "Push on this device".

### Email

From [0009](decisions/0009-email-channel.md):

- **Who gets one.** Only the member's confirmed email
  ([accounts 0027](../accounts-and-access/decisions/0027-confirmed-email.md)),
  only while a mail server is set
  ([architecture 0020](../architecture/decisions/0020-email.md)), never a
  disabled member, and only for a type whose email switch is on (off by
  default) and that offers email.
- **Quiet hours drop it,** as they drop push. It is never sent later.
- **One email per notification,** on a bounded in-process queue: 2 at a time,
  at most 500 waiting, the oldest dropped when full. It is sent after delivery,
  so it never delays the in-app list, push or the caller, and is never retried.
  A failure is logged at warn with the notification id, type and reason, never
  the address. The push queue and this one are the same `SendQueue`.
- **The message** is rendered on the server in the member's language with the
  shared email layout, through the push's `NotificationTextRenderer`. The
  title is the subject, cut to 200 characters; the body is the paragraph. The
  button "Open in NotHomeAlone" is the item's absolute link on the instance's
  origin, `/notifications` when it has none. The footer says the member gets
  the email because email is on for that type, and links to
  `/account/notifications`.

### The mobile app's push

From [0008](decisions/0008-mobile-app-push.md); the iOS relay comes later.
On the server:

- **Same channel, table and gate.** An Android phone's push goes out through
  the web push channel, from the same `push_subscriptions` table, after the
  same settings per type and quiet hours.
- **The kind comes from the session.** A registration made with the app's
  bearer session is stored as `mobile-app`, one made with a browser's cookie
  session as `browser`. The request body can't choose it.
- **One registration per app session.** It ends with the session (signing
  out, or ending it from the sessions list), with the member's removal, and in
  the hourly chore, as a browser's does. An app session is never on a shared
  device, so the 409 for one can't arise.
- **Endpoints.** An app endpoint on the browsers' list of push hosts passes.
  Any other must be https on the default port, with no user or password, and
  every address its host resolves to must be public. Refused, with 422
  `push-service-not-allowed`: loopback, private, link-local, CGNAT
  (`100.64.0.0/10`), unique-local (`fc00::/7`), multicast, unspecified and
  documentation ranges, 6to4 and NAT64; an IPv4-mapped IPv6 address is checked
  as the IPv4 inside it. An admin can't allow an internal distributor.
- **Checked again at each send.** For an app endpoint off the list, the host
  is resolved and checked before every push, and that checked address is the
  one sending connects to. A host that now resolves to a refused address makes
  the push fail.

On the Android app
([mobile app › Push](../mobile-app/spec.md#push) has the details and the
manual delivery check):

- **UnifiedPush in both builds**, with the embedded FCM distributor in the
  Play build only, which needs no Firebase project. The F-Droid build needs a
  distributor app such as ntfy.
- **Registration.** Each start while signed in, the app reads
  `GET /api/v1/notifications/push` for the VAPID key and the endpoint the
  server holds, registers, and PUTs its endpoint and keys when they differ.
  A shared device doesn't register.
- **Showing.** A push shows in the Android channel of its `namespace`, and a
  newer push with the same `tag` replaces the shown one. A payload of an
  unknown `v` is dropped.
- **Tapping** opens `link` with the module's tab root under it and marks `id`
  read; a link the app can't show opens the notifications list.
- **The member's switches** per type and quiet hours stay on the server; the
  Android channels only let a member mute a whole module on one phone.

### Push payload

The contract every push carries, for the web app's service worker and the
mobile app: `pushPayloadSchema` in
`packages/contracts/src/notifications/push-payload.ts`.

```ts
{ v: 1,
  id: string,        // the in-app notification's id; a tap marks it read
  namespace: string, // the notification type's module namespace, e.g. "chat"
  title: string,     // rendered in the recipient's language
  body: string,      // empty for none
  link: string,      // a web path; "/notifications" when the notification has none
  tag: string,       // "<namespace>:<itemId>", or the notification's id with no item
  action?: "locate" } // the mobile app's only; none for a notification
```

- **Readers ignore fields they don't know**, so a field may be added in the
  same version. A reader drops a payload whose `v` it doesn't know; the web
  shows a generic notification for it.
- **`namespace`** is for the app's notification channel per module; the web
  ignores it.
- **`action`** asks the mobile app to do something besides showing the push.
  `locate` is "locate now"
  ([location 0007](../location/decisions/0007-live-position-and-locate-now.md)):
  not a notification type, so its `id` is no in-app notification's, and it goes
  to the member's `mobile-app` registrations only. An app that doesn't know
  `action` shows the push and does nothing else.
- **Size:** the encoded JSON stays under 3,000 bytes with the longest title and
  body, well under what FCM and APNs take.
- **`Topic`:** every push, browser or app, carries the `Topic` header: the
  base64url, without padding, of the first 24 bytes of SHA-256 of the tag in
  UTF-8, always 32 characters (RFC 8030's limit). For the tag `chat:abc` it is
  `IQahAKVAo8iFUzawT2En86_Erx5f8_xw`.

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

### Marking read

- A module calls `markRead` with its key, item ids and one member, when that
  member has dealt with the items elsewhere than the notification list.
- It marks that member's unread rows of those items read, and tells the member
  with `notifications-changed` only when at least one row changed.

### Keeping and deleting

- A notification is kept 90 days, read or not. An hourly chore, "old
  notifications", deletes the older ones.
- Removing a member deletes their notifications, in the removal's transaction
  ([modules 0013](../modules/decisions/0013-module-contract-as-built.md)).
- Deleting a module's data deletes its notifications in the same transaction.
  Modules never touch notification rows.

## Settings and quiet hours

From [0003](decisions/0003-quiet-hours-and-settings.md), as built in
[0007](decisions/0007-settings-as-built.md) and amended by
[0009](decisions/0009-email-channel.md).

- **Per type.** For each notification type, each member switches in-app,
  push and email on or off. In-app and push are on by default, email is off,
  and only a row that differs from the defaults is stored (deleted only when
  all three are at their defaults).
- **Email** has a switch only for a type that offers it. A stored "on" stays
  while email is unavailable (no mail server, or no confirmed email) and
  applies again once it is available.
- **The four combinations:**
  - both on: the notification is in the in-app list and is pushed;
  - in-app on, push off: in the list only;
  - in-app off, push on: pushed only, with no row in the list. Tapping the
    push opens its link; its call to mark the notification read answers 404,
    which is harmless;
  - both off: nothing.
- **The types listed** are those the member may receive now: platform types
  (admin alerts only for admins), and the types of switched-on modules where
  the member's permission isn't none. A setting for a type that no longer
  reaches the member is kept and applies again when it does.
- **Quiet hours** are the member's own, off by default, with a start and an
  end that must differ (equal times are refused). They are in the member's own
  time zone: the one they set in their profile, or the family's
  ([accounts 0025](../accounts-and-access/decisions/0025-member-time-zone.md)),
  worked out at each delivery. The check compares the wall-clock time in that
  zone, so daylight saving needs no special case. A start before the end is
  quiet from the start up to the end; otherwise the hours cross midnight.
- **During quiet hours** nothing is pushed or emailed. The notification still
  lands in the in-app list, unread, when in-app is on for its type, and isn't
  pushed or emailed later.
- **When in-app is off for a type and quiet hours are on,** a notification of
  that type that arrives in quiet hours is lost for the member: nothing is
  stored, pushed or emailed.
- **One gate** answers for every notification, so a change applies at the next
  delivery. It is the same in the server and in a server command's process.
- **Admin alerts** follow the admin's settings and quiet hours like any other
  type, including those of `reset-admin`.
- **Routes**, each on the caller's own settings and not audited:
  - `GET /api/v1/account/notification-settings`: the member's time zone, quiet
    hours and the types listed, each with its in-app, push and `email`
    switches and `emailOffered`, plus `emailAvailability`: `email-not-set`
    (checked first), `no-confirmed-email` or `available`;
  - `PUT /api/v1/account/notification-settings/types/:type` with
    `{ inApp, push, email? }`: 404 for an unknown type or one the member can't
    receive. `email` left out keeps the stored value, so an older mobile app
    that sends only `{ inApp, push }` keeps the member's choice. Email on for a
    type that offers none is 400 `validation-failed`; email on while
    unavailable is 409 `notification-email-unavailable`, with the reason in
    `reasons`;
  - `PUT /api/v1/account/notification-settings/quiet-hours` with
    `{ enabled, from, to }`.

  Each PUT answers the whole settings.

- **The page,** Account › Notifications, has a Quiet hours section and a
  card per module, with the platform types under "Account and server". A module's
  web surface may add `notificationSettings`, a component the card renders at
  its top for the module's own member settings, such as the task reminder
  time. The card hosts the slot and owns none of its rules. The push
  switches stay usable on a device without push, as the settings are the
  member's, not the device's.
- Removing a member deletes their settings and quiet hours.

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
  fires, is skipped or is dropped. Tasks deliberately declares none: each
  recurring copy is its own task, with its reminder written when it is made
  ([tasks 0012](../tasks/decisions/0012-reminders-as-built.md)).
- **The calendar's types.** `calendar.event-reminder` (a member's default or
  own reminders of an event) and `calendar.birthday-reminder` (profile
  birthdays and hand-made Birthday events) store only each member's next
  reminder moment of an item: one row, with every choice due then. Their
  `nextReminders` gives the one after it, and their `itemVisibleTo` is the
  calendar's own view rule, a profile birthday always seen
  ([calendar 0011](../calendar/decisions/0011-reminders-as-built.md)).
- **Documents' type.** `documents.document-expires` stores every moment still to
  come of a document, for its owner and each member picked, so it needs no
  `nextReminders`. Its params hold only the title, the date and how long is
  left, and its `itemVisibleTo` is the documents' own view rule
  ([documents](../documents/spec.md#reminders)).
- **Chat's types.** `chat.room-message` (General and family rooms) and
  `chat.private-message` (private rooms and direct messages) are keyed by the
  conversation, one row per member and conversation, and `chat.mention` by the
  message, as is `chat.poll-closed`. They carry no message text or poll
  question, are in the app and by push only, and are withdrawn and marked read
  as the member reads
  ([chat 0012](../chat/decisions/0012-seen-by-unread-and-notifications-as-built.md),
  [chat spec](../chat/spec.md#polls)).
- **Time zones.** `ModulePlatform.timeZones.ofMember(tx, memberId)` answers a
  member's own zone, else the family's, through the caller's transaction. A
  module whose reminders depend on a zone declares `memberTimeZonesChanged` on
  its definition, which re-times these members' future reminders; it is
  called when the member's own zone or the family zone changes. Accounts calls
  it for the member who changed their zone, and the family-settings change of
  the family zone calls it for every member, since the family zone is an input
  to anyone's reminders.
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

## Assistant connected

`assistant-connected` is a platform type for members: it tells one that an
assistant was connected to their account
([assistants](../integrations/assistants.md#connecting)). Its param is `name`,
which the app gave itself; it links to `/account/assistants`.

## Messages from connections

`connection-message` is a platform type for members: what a connection such as
Home Assistant [sends them](../integrations/home-assistant.md#sending-a-notification).
Its params are `connectionName`, `title` and `text`. The title always starts with
the connection's name; the body shows only when there is a text. It has no link.

## Admin alerts

Platform notification types for admins only
([0001](decisions/0001-notifications-domain.md)), declared in
`platform-notification-types.ts` and delivered like any other type. Their texts
are in the `notifications` namespace, under the type's name.

| Type | Params | Link | Fired by |
|---|---|---|---|
| `admin-reset` | `adminName`: the reset admin's display name at the time | `/settings/audit-log` | `reset-admin` |
| `free-space-low` | `context`: `twiceReserve` or `reserve`; `free` and `reserve` in GB, one decimal | `/settings/files` | the free-space watch |
| `backup-failed` | `context`: `target-missing`, `not-mounted`, `not-writable`, `out-of-space` or `snapshot-failed`; `day`: `YYYY-MM-DD` | set by part 12 | part 12's backup run |
| `backups-work-again` | none | set by part 12 | part 12's backup run |
| `ai-provider-needs-admin` | `context`: why calls fail, one of `aiProviderAdminReasons` | `/settings/integrations` | the first ["Just say it"](../integrations/ai-provider.md#when-it-fails) that fails so, until a call works again |
| `webhook-switched-off` | `context`: `gone` or `failing`; `name`: the webhook's | `/settings/integrations` | a [webhook](../integrations/webhooks.md#retries-and-giving-up) that answered 410 Gone or failed for 5 days |
| `connections-need-update` | none | `/settings/integrations` | the first start after the update that ended [home or away](../integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user), while a connection may know who is home |
| `webhooks-to-set-up-again` | `names`: the webhooks', joined with commas | `/settings/integrations` | the same start, when webhooks were told of home or away |

The texts show numbers with `{{free, number}}`, so each language writes them
its own way (`3,5` in Polish).

### Admin reset

- `reset-admin <username>` alerts every other enabled admin
  ([accounts 0024](../accounts-and-access/decisions/0024-server-commands-in-audit-log.md)):
  admins other than the reset one who are neither disabled nor removed. Accounts
  works them out in the reset's transaction, and the alert goes once it
  commits.
- A delivery failure is logged. The reset still writes its audit entry and the
  command still prints the link.
- **From the command's process.** The command runs as its own process on the
  server's database. It builds its own notifications on that database, with the
  same channels and gate as the server: both build them with
  `createNotificationChannels`. Web push, email and members' settings per type
  apply to its alerts as they do to the server's. The command waits until the
  alert's pushes and emails are sent before it exits
  ([0009](decisions/0009-email-channel.md)).
- **Open screens catch up on their next fetch.** No signal goes between the
  processes, so no `notifications-changed` reaches open screens. They show the
  alert on their next fetch: a page load, a reconnect, or the next
  `notifications-changed` for another reason. Resets are rare, and push
  covers the urgent case.

### Free space low

When to fire is installation's
([0017](../installation/decisions/0017-free-space-alert.md)); the watch is
`FreeSpaceWatch` in `platform/storage/free-space-watch.ts`.

- **Two lines:** twice the upload reserve (4 GB by default) and the reserve.
  The reserve is read from the file settings on each check, so a changed
  reserve moves the lines.
- **Firing:** free space under an armed line fires it once, with that line's
  `context`. A single drop under both lines sends one `reserve` alert and
  marks both fired.
- **Re-arming:** a fired line fires again only after free space is back at or
  above the line plus 5% of the reserve (about 100 MB by default). A disk that
  hovers at a line doesn't alert again and again.
- **Kept:** which lines fired is kept in `free_space_alerts`, one row per
  family, so a restart doesn't alert again.
- **When it checks:** at start and then hourly, as one of the server's hourly
  chores; when an upload is refused for the reserve, without making the upload
  wait, so admins hear at once; and after each backup, as part 12's backup run
  calls `check()`.
- **An unreadable data volume** is logged and changes nothing.

### Backup alerts

- `backup-failed` and `backups-work-again` are declared, with their texts, but
  nothing fires them yet. Part 12 (Installation, updates and backups) fires them
  from the backup run
  ([installation 0016](../installation/decisions/0016-backup-alerts.md);
  [updates and backups](../installation/updates-and-backups.md#alerts-to-admins)).
