# 0011: Reminders as built

How the calendar's reminders were built: each member's defaults, their own
reminders on an event, birthday reminders, and keeping only each member's
next reminder moment of an item in the notifications' reminders table.

- **Status:** agreed, 2026-12-14, in [Calendar: default, per-event and birthday reminders](/tasks/08259232-d2d4-43c5-99aa-61b4b8e7e3f2).

## Context

[0005](0005-reminders.md) decides the defaults, own reminders and birthday
reminders, and that they fire at the event's real moment.
[notifications 0002](../../notifications/decisions/0002-reminder-scheduling.md)
and [0006](../../notifications/decisions/0006-reminders-as-built.md) give the
reminder port, the timer and `nextReminders`;
[tasks 0012](../../tasks/decisions/0012-reminders-as-built.md) added
`timeZones.ofMember`, `memberTimeZonesChanged` and the `notificationSettings`
web slot. [0008](0008-events-core-as-built.md) gives the occurrences and
[0010](0010-birthdays-as-built.md) the profile birthdays and their stable id.

## Decision

**Two notification types.** `calendar.event-reminder` covers the default and
own reminders of events. `calendar.birthday-reminder` covers the birthday
default, for profile birthdays and for hand-made Birthday events. Each has a
title, a body picked by the stored `context` (`timed`, `allDay`, `event` for a
Birthday event, `birthday`, `birthdayAge`) and a settings label, in English
and Polish. `itemVisibleTo` is the repository's view rule for events; a
profile birthday (`birthday-<memberId>`) is seen by every member.

**Defaults.** `calendar_reminder_settings` holds one row per member that
changed them: timed minutes before (0/5/10/15/30/60/120/1440/2880/10080,
default 60), all-day days before (0/1/2/7, default 1) at a minute of the day
(default 18:00), birthdays the same (default 0 at 08:00). Each may be None
(null). No row means the defaults; saving the defaults deletes the row.
`GET/PUT /api/v1/calendar/reminder-settings`; a choice not offered answers
400 (validation failed).

**Own reminders.** `calendar_event_member_reminders` holds one row per member
per series (`event_id` → `calendar_events` on delete cascade), its `choices` a
JSON list of up to 3 distinct choices, each `{ minutesBefore }` or
`{ daysBefore, time }`. An empty list is Off; no row is "use my default". A
changed occurrence uses its series' row. A choice of the other kind than the
occurrence's is left out, and when none is left that kind's default applies,
so a member who set "1 hour before" and an occurrence moved to all-day still
gets reminded. `GET/PUT/DELETE /api/v1/calendar/events/:eventId/my-reminders`
need view and that the caller sees the event (else 404). They write only the
caller's row; GET answers the stored choices with the effective ones shown.

**Who is reminded** (`domain/effective-reminders.ts`): own reminders first,
then the birthday default for every viewer of a Birthday event, then the
timed or all-day default for a member who takes part, else nobody.

**Moments** (`domain/reminder-moment.ts`). Timed: the occurrence's real
start in the event's zone less real minutes. All-day and birthdays: the
chosen time on the date that many days before the first day, on the member's
own wall clock (`timeZones.ofMember`), a time in a gap moved on by it and a
repeated one taken first. Stored in UTC.

**Only the next moment.** Per member and item one row is stored: the
earliest moment after now, with every choice tied at it. `nextEventReminder`
walks `nextOccurrence` from 8 days before the moment and stops once an
occurrence starts more than 8 days after the best moment found, or after 400
occurrences; a birthday looks 2 years ahead. The types' `nextReminders` asks
`CalendarReminders.nextOf` once a row fires. A series ended by a date bounds
its schedule's walk at that date, so asking past its end is cheap.

**Params, worked out when stored.** An event's: the title, the day (the
occurrence's first day, or its start's day on the member's wall clock), the
time `HH:MM` there or null, whether it is a Birthday event and its age. A
profile birthday's: the name, the date and the age. The link is
`/calendar/events/<seriesId>?at=<key>` (no `at` on an event that doesn't
repeat), or `/members/<memberId>` for a profile birthday. The adapter turns
these into the notification's `context` and keys.

**Kept in step, in the change's own transaction.** `CalendarReminders`
(`application/calendar-reminders.ts`):

- `syncEvent` re-times every viewer of an event: after create, an edit in any
  scope, a share, a change of who takes part or of the category, and deleting
  one occurrence or this and following. When the series is gone it removes
  the event's reminders, so deleting a series needs no call of its own; its
  own-reminder rows go by the foreign key's cascade.
- `seriesSplit` copies every member's own row to the new series, then syncs
  both.
- `syncEventFor` re-times one member's reminder of one event, after their own
  reminders on it change.
- `syncMember` re-times a member's reminders of every event they see that
  has an occurrence from now on (`EventRepository.seenFrom`, which also keeps
  a changed occurrence moved past its series' end) and of every birthday:
  after their settings change, their time zone changes
  (`memberTimeZonesChanged`) or they join.
- `syncBirthday` re-times everyone's reminders of a profile birthday, or
  removes them when it has none.
- `memberProfilesChanged` ([modules 0014](../../modules/decisions/0014-member-change-hooks.md))
  calls `syncBirthday` and `syncMember` for each member named; it reads the
  profiles as they are, so running it twice gives the same rows.
- `memberRemoved` deletes the member's settings and own rows and removes the
  reminders of their birthday; `deleteData` deletes both tables.

The application takes the module's repositories, already bound to the
transaction, rather than a `tx` argument, as the calendar's other use cases
do.

**On the web.** The Calendar card in Account › Notifications
(`reminder-settings-section.tsx`, in the `notificationSettings` slot) has a
row each for timed, all-day and birthdays, each a select with None and, for
days, a time, with a hint that times follow the member's own zone. The event
page's "My reminders" block shows the effective reminders ("Default: 1 hour
before", "Off", or the member's own), with Change (up to 3 from the times
offered for the occurrence's kind), Turn off and Use my default, and notes
that they apply to every repeat of a repeating event.

**Delivery.** No calendar code: the platform's delivery checks
`itemVisibleTo`, the module's state and the member's permission when a
reminder fires, so an event made private or deleted since, a switched-off
module or a permission of none sends nothing.

## Consequences

- A repeating event or a birthday costs one row per member who is reminded,
  whatever its repeats.
- Any change to an event re-times all its viewers' rows; a family is small,
  so this stays cheap.
- A changed occurrence can't have own reminders of its own; they are the
  series'.

## Alternatives rejected

- **Storing a row per choice or per occurrence:** more rows to keep in step
  for no gain, since only the next one fires.
- **Own reminders per occurrence:** the screen and the storage get harder,
  and [0005](0005-reminders.md) keeps them per event.
- **All-day times on the event's zone:** the member would be reminded at
  18:00 somewhere else; quiet hours and tasks use the member's own zone.
