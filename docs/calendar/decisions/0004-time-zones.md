# 0004: Events keep their own time zone, screens show the device's

There is one family time zone. A timed event keeps its own zone, by default
the family's; screens show times in the device's zone.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

An event has a start and an end or is all day, and may repeat
([product 0010](../../product/decisions/0010-calendar-scope.md)). Members
travel, and reminders ([0005](0005-reminders.md)) must fire at the right
moment. No time zone was set anywhere in the docs before.

## Decision

- **Family time zone:** a family setting, by default the server's at install.
  Where it is set is asked in
  [accounts-and-access](../../accounts-and-access/README.md#open-questions).
- **A timed event** keeps its own time zone, by default the family's, and may
  pick another (a flight abroad). It is stored as a local time plus its IANA
  zone, not as UTC alone, and its repeats are worked out in that zone, so a
  weekly 17:00 match stays at 17:00 across daylight-saving changes.
- **Screens** show times in the device's time zone. When that differs from
  the family's, a note such as "Times in New York time" shows, with a switch
  to family time.
- **All-day events and birthdays** are dates, the same everywhere.
- **The feed** sends each event with its time zone ([0002](0002-ical-feed.md)).
- **Reminders** fire at the event's real moment.

> Store a timed event as local time plus its IANA zone, not as UTC alone, and
> expand repeats in the event's zone. That way a weekly 17:00 match stays at
> 17:00 across daylight-saving changes. Where the family time zone is set goes
> to accounts-and-access, as you propose. (the answerer)

## Reasons

- It is how calendars usually work: a reminder for the kids' 17:00 match
  fires at the right moment wherever a Parent is, and phone calendars treat
  the feed the same way.
- The note and switch keep the family's home time one tap away.
- Tasks' due times need the family time zone too, so it is a family setting.

## Alternatives rejected

- **Everything in the family time zone:** a travelling member reads wrong
  local times, and an event abroad can't be entered in its own zone.
- **No family time zone, each event in its creator's device zone:** an event
  made while travelling lands in the wrong zone, and all-day dates shift.
