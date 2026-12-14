# 0008: The events core as built

How events, their repeats, scopes and permissions were built: what the later
Calendar Tasks (views, birthdays, reminders, comments, the feed) build on.

- **Status:** agreed, 2026-12-14, in [Calendar: events, repeats, time zones and who may do what](/tasks/55229f9e-88ac-4fa7-95da-bf95e99225fe).

## Context

The spec ([An event](../spec.md#an-event), [Who may do what](../spec.md#who-may-do-what)),
[0004](0004-time-zones.md) and [0006](0006-edit-and-delete.md) say what an
event is and who may change it. The Tasks core
([tasks 0009](../../tasks/decisions/0009-tasks-core-as-built.md)) is the
pattern for the module's layout, visibility and live events.

## Decision

**The module.** `calendar`, switchable, between the shopping list and tasks.
A Parent starts with edit and a Child with view. Removing a member deletes
their private events and keeps their shared ones, with their participant rows
shown as a removed member. `deleteData` removes every calendar row. There are
no notification types yet.

**Storage** (`modules/calendar/adapters/sqlite/schema.ts`, every table with
`family_id`):

- `calendar_events` holds a series, a single event, or a changed occurrence
  (`series_id` and `original_start` set, deleted with its series).
- A timed event keeps `start_local` and `end_local` as `YYYY-MM-DDTHH:mm`
  plus its IANA `time_zone`. An all-day event keeps dates as `YYYY-MM-DD`,
  with the end inclusive, and no zone. A zone given for an all-day event is
  ignored.
- `repeat` is the shared `Repeat` as JSON, on a series only.
- `starts_at_utc`, `ends_at_utc` and `repeat_ends_at_utc` (null for never)
  only pre-filter rows by range; all-day rows are widened by 14 hours each
  way. The truth is the local times and the zone.
- `calendar_event_exclusions` holds the occurrences deleted alone (EXDATE in
  the feed). `calendar_event_participants` holds who takes part.
- Text limits: title 1–120, place up to 200, description up to 2000.
- **Categories**, a fixed list, `event` by default: event, birthday,
  anniversary, appointment, sport, meeting, bill, holiday, other.

**The occurrence key** is an occurrence's original local start in the event's
zone (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`). A changed occurrence keeps its key
when it moves. It becomes RECURRENCE-ID in the feed.

**Repeats** are worked out on the wall clock, as
[0007](0007-recurrence-library.md) explains. A weekly rule's weekdays must
include the start's weekday, and a monthly rule's day must be the start's day;
otherwise the answer is 400 `repeat-not-on-start`, and the form presets both.
A monthly repeat on the 29th to 31st falls on the last day of shorter months,
as in Tasks (`BYMONTHDAY=28..d;BYSETPOS=-1`). A yearly repeat on 29 February
works the same way with `BYMONTH=2`.

**Scopes.** A change or a delete of a repeating event names `this`,
`following` or `series`, with the occurrence's key for the first two. An
event that doesn't repeat ignores the scope.

- **This occurrence:** a change stores a changed occurrence, a full copy with
  its own participants. A delete adds an exclusion. When that removes the
  last occurrence left of a series that ends, the series is deleted.
- **This and following:** the series is split. The old one ends the day
  before, and a series ending "after N times" is split into k and N−k times.
  Changed occurrences and exclusions from the split on move to the new
  series. If the change touches the time, the zone or the repeat, the
  changed occurrences that moved are dropped, as Google Calendar does. On
  the first occurrence this is the same as the whole series. A delete ends
  the series the day before, and deletes it when no occurrence is left.
- **The series:** changed fields go to the series and to each changed
  occurrence. A change of the time, zone or repeat resets the changed
  occurrences' own times, and drops the changed occurrences and exclusions
  that are no longer on the schedule. A delete removes every row through one
  `deleteEvents(tx, ids)`, which comments and reminders extend later.
- **Times are the occurrence's** the change names, in every scope. For the
  series, the series moves by as many days as that occurrence moved, takes
  its new time of day and length, all day or not (`movedWith` in
  `domain/event.ts`), as Google Calendar does. Without an occurrence, the
  times are the series' first occurrence's.
- A change answers the event and occurrence to open: the new series for
  "this and following", and for the series the occurrence where it moved.

**Who may do what** (`domain/event-permissions.ts`, mirroring Tasks):
`maySee`, `mayMake`, `mayEdit`, `mayShare`, `mayDelete`, `mayTakePart`,
`mayComment` and `maySetOwnReminders`.

- A private event is only its owner's. Anyone else, a Parent or an admin
  too, gets 404, never a hint that it exists. A private event has no
  participant but its owner.
- Share makes a private event shared, once; sharing a shared event answers
  400 `event-already-shared`. An edit takes no `private` field, so one that
  sends it answers 400 `validation-failed` and a shared event never turns
  private.
- Participants are checked only when they are newly added: a member who
  takes part and later loses view stays listed until someone removes them.
  A member added with permission none answers 400 `participant-not-allowed`.
- The repository's `visibleTo(eventId, memberId)` answers whether the member
  sees the event, for notifications' `itemVisibleTo` and the feed.

**Problem answers.** As in Tasks, an event the caller doesn't see answers the
generic `not-found` (404), and an action they may not take answers the generic
`forbidden` (403), not the module's own `calendar-event-not-found` and
`calendar-action-not-allowed` that the Plan named. An occurrence that isn't
one also answers `not-found`. A Child with view who makes or changes an event
is refused by the module gate with 403 `module-permission-too-low`. The
calendar's own 400s are `event-ends-before-start`, `repeat-not-on-start`,
`participant-not-allowed` and `event-already-shared`.

**API** (`/api/v1/calendar`): `GET /occurrences?from&to&timeZone&takingPart`
(dates, at most 400 days; each item has `kind: "event"`, so birthdays can add
`kind: "birthday"`), `GET /participants`, `POST /events`,
`GET /events/:eventId?occurrence=`, `PATCH /events/:eventId` with
`{ scope, occurrence?, changes }`, `DELETE /events/:eventId?scope&occurrence`
and `POST /events/:eventId/share`. Reading needs view and the rest need edit.
A `timeZone` left out means the family's.

**Live events**, ids only: `calendar.event-created`, `event-changed`,
`event-deleted` and `event-shown`. A private event's go to its owner alone, a
shared event's to everyone with view, and sharing sends `event-shown` to
everyone with view. Splitting a series sends `event-changed` for the old
series and `event-created` for the new one.

**Interfaces later Tasks reuse:** `instantOf`, `localOf` and `durationOf` in
`domain/event-time.ts`; `toRRule`, `expandOccurrences`, `nextOccurrence` and
`occurrenceAt` in `domain/recurrence.ts`; and the permission functions above.
On the web, `shown-time-zone.ts` has `useShownTimeZone()` and `TimeZoneNote`
for the views Task.

## Reasons

- Local time plus a zone is what the user typed, and it keeps repeats at
  their local time; the UTC columns are an index only.
- Keying an occurrence by its original start matches RECURRENCE-ID, so the
  feed needs no mapping.
- The generic 404 and 403 match Tasks and never reveal a private event.

## Alternatives rejected

- **Storing UTC moments:** a zone's rules can change, and moving a series
  across daylight saving would shift its local time.
- **Expanding repeats on the web:** each screen and the feed would need the
  library ([design-system 0011](../../design-system/decisions/0011-fullcalendar-views.md)).
- **Keeping an empty series** once each occurrence is deleted alone: a row
  nobody can see or reach.
