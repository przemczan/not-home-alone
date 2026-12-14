# 0007: rrule-temporal works out repeats

The server works out an event's repeats with `rrule-temporal` and the
`temporal-polyfill` Temporal. The feed writes the same RRULE the screens
expand.

- **Status:** agreed, 2026-12-14, in [Calendar: events, repeats, time zones and who may do what](/tasks/55229f9e-88ac-4fa7-95da-bf95e99225fe).

## Context

A repeating event keeps its local time across daylight-saving changes, worked
out in its own IANA zone ([0004](0004-time-zones.md)). The iCal feed
([0002](0002-ical-feed.md)) writes each series as an RFC 5545 RRULE with
EXDATE and RECURRENCE-ID, so the rule the screens expand should be the rule
the feed writes. Screens get occurrences from the server, never a rule
([design-system 0011](../../design-system/decisions/0011-fullcalendar-views.md)),
so only the server needs a library. A dependency adds well under 50 MB of
memory ([architecture 0019](../../architecture/decisions/0019-memory-baseline.md)).

## Decision

- **`rrule-temporal` 2.3** with **`temporal-polyfill` 1.0**, in the server's
  dependencies only. It is RFC 5545 in full: TZID, BYSETPOS, UNTIL, COUNT,
  EXDATE and `toString()`.
- Checked before adopting it, on 2026-12-14:
  - It is maintained; its last release was on 2026-12-04.
  - BYSETPOS, TZID, UNTIL, COUNT and EXDATE work.
  - Loading it with the polyfill adds about 31 MB of RSS.
- **Expanding on the wall clock.** The schedule is worked out on a zone
  without offsets, as a rule over local times. Each occurrence's local start
  then becomes a moment in the event's own zone, one occurrence at a time
  (`domain/recurrence.ts`). The reason: with DTSTART in a clock-forward gap,
  such as 02:30 on 2026-03-29 in Europe/Warsaw, rrule-temporal expanding in
  the zone moves every later occurrence to 03:30. On the wall clock, only the
  occurrence on the gap's day moves, as RFC 5545 says.
- `toRRule(repeat, start)` writes the rule without DTSTART; the feed adds
  DTSTART;TZID, EXDATE and RECURRENCE-ID around it.
- The repeat's shape is shared with Tasks (`packages/contracts/src/repeat.ts`),
  but Tasks keeps its own expansion
  ([tasks 0010](../../tasks/decisions/0010-recurring-as-built.md)): a task repeats
  on dates, with no zone and no feed.

## Reasons

- A single RRULE writer for both the screens and the feed, so they can't disagree.
- Temporal's `ZonedDateTime` carries the zone, so local times are never
  faked as UTC.
- Its size fits the memory budget.

## Alternatives rejected

- **`rrule` alone:** it fakes local times as UTC dates, which gives
  known daylight-saving bugs (an occurrence an hour off after the change)
  unless every caller corrects them.
- **ical.js:** it expands with a VTIMEZONE component, which we would have to
  build for every IANA zone ourselves.
- **Hand-rolled, as Tasks does:** the feed would then need a second writer
  for RRULE, BYSETPOS and EXDATE, and the two could drift.
