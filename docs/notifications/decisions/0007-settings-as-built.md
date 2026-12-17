# 0007: Settings as built

Per-type settings and quiet hours are built, with one gate that every
delivery passes through, in the server and in server commands alike.

- **Status:** Amended by [0009](0009-email-channel.md) (an email switch, its column and answers, and its gate), 2026-12-17. Agreed 2026-12-13, in [Notification settings and quiet hours](/tasks/337c3635-4c8e-46e7-82e4-86912e875e3f).

## Context

[0003](0003-quiet-hours-and-settings.md) decided that each member switches
in-app and push per type and sets quiet hours in their own time zone.
[0004](0004-delivery-as-built.md) built delivery with a gate that allowed
everything. Members had no time zone of their own until
[accounts 0025](../../accounts-and-access/decisions/0025-member-time-zone.md).

## Decision

**Tables.** Both have no foreign key on `member_id`, as the platform sits
below accounts.

- `notification_type_settings`: `family_id`, `member_id`, `type`, `in_app`,
  `push`, `changed_at`; primary key `(family_id, member_id, type)`. Both
  switches are on by default; only a row that differs is stored, and setting
  both on again deletes it.
- `notification_quiet_hours`: `family_id`, `member_id`, `enabled`,
  `start_minute`, `end_minute`, `changed_at`; primary key
  `(family_id, member_id)`. Minutes are 0 to 1439 and must differ (a CHECK).
  No row means off; the page offers 22:00 to 07:00 when off.

**The gate.** `SettingsGate` implements `NotificationGate.allows({ recipient,
type, channel, at })`:

- `in-app` is allowed unless the row says in-app is off;
- any other channel is a push, allowed unless the row says push is off or `at`
  is within the member's quiet hours.

It is synchronous, does at most two primary-key lookups and has no cache, so a
change applies at the next delivery. It is built in the shared
`createNotificationChannels` factory, which the server and the server commands
both use, so the alerts of `reset-admin` obey it too. Admin alerts pass
through it like any type.

**Quiet hours.** The zone is the member's, resolved through the accounts
helper `memberTimeZone` on every delivery from the family settings, by the
notification recipients port. `isWithinQuietHours(at, zone, start, end)`
formats `at` in the zone with a cached `Intl.DateTimeFormat` (24-hour) to get
the wall-clock minute. With start before end, it is quiet from start up to
end; otherwise across midnight.

**Routes,** member access, on the caller's own settings, not audited:

- `GET /api/v1/account/notification-settings` answers `{ timeZone, quietHours:
{ enabled, from, to }, types: [{ type, moduleKey, namespace, labelKey,
inApp, push }] }`, with `from` and `to` as `HH:MM`.
- `PUT /api/v1/account/notification-settings/types/:type` with `{ inApp,
push }`; 404 `notification-type-not-found` for an unknown type or one the
  caller can't receive.
- `PUT /api/v1/account/notification-settings/quiet-hours` with `{ enabled,
from, to }`; equal times answer 400.
- Each PUT answers the whole settings.

**The types listed** are those the member may receive now: platform types
(admin alerts only for admins), and module types of switched-on modules where
the member's permission isn't none. A type's label is its optional
`settingsLabelKey`, else its `titleKey`; admin types use
`notifications:types.<name>`.

**Removing a member** deletes their rows in both tables, in the removal
transaction.

## Decisions taken while building

- **Comparing wall-clock times** in the member's zone handles daylight saving
  with no offset arithmetic, and a skipped or repeated hour needs no special
  case.
- **Rows are kept** for types that no longer reach the member (module off,
  permission none) and apply again when the type comes back.
- **In-app off, push on stores nothing.** The push is sent and its link opens;
  its mark-read call answers 404, which is harmless.
- **A notification can be lost.** With in-app off for its type and quiet hours
  on, one that arrives in quiet hours is neither stored nor pushed. That
  follows from [0003](0003-quiet-hours-and-settings.md) (nothing pushed in
  quiet hours, nothing pushed later) and the member's own choice to turn the
  list off for the type.
- **Push switches stay usable on a device without push,** as settings belong
  to the member and not to a device.
- **No cache in the gate,** so a server command's process, which has no
  running server to tell, sees a change at once.

## Alternatives rejected

- **A cache in the gate, cleared on change:** a server command's process
  couldn't be told, and two lookups are cheap.
- **Quiet hours as a UTC offset:** daylight saving would move them twice a
  year.
- **Storing every type's row for every member:** rows for each new type and
  member, for what the defaults give.
