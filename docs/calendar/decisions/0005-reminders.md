# 0005: Each member sets their own event reminders

Each member has a default reminder for events they take part in, and may set
their own reminders on any event they can see. The creator never sets others'.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

Reminders come by web push
([product 0010](../../product/decisions/0010-calendar-scope.md)), with
settings per type and quiet hours
([product 0011](../../product/decisions/0011-across-modules.md)). familyhub.pl
lets the creator set reminders on the event
([research](../../product/research/familyhub-calendar.md#main-flows)). Tasks
gave each member one reminder setting and none per task
([tasks 0006](../../tasks/decisions/0006-reminders.md)).

## Decision

- **Default:** in each member's calendar notification settings, for events
  they take part in: a timed event 1 hour before; an all-day event the day
  before at 18:00.
- **Per event:** on any event they can see, a member may change their own
  reminders, up to 3, or turn them off.
- **Times offered:**
  - timed events: at start, 5, 10, 15 or 30 minutes, 1 or 2 hours, 1 or 2
    days, or 1 week before;
  - all-day events: on the day, 1 day, 2 days or 1 week before, at a time
    they choose.
- **Birthdays** ([0001](0001-birthdays.md)) remind every member who sees
  them, by default on the day at 08:00; each member may switch this off.
- An event a member doesn't take part in reminds them only if they set a
  reminder on it themselves.
- The creator never sets other members' reminders.
- How a reminder is delivered is asked in
  [live-updates](../../live-updates/README.md#open-questions).

> An event a member doesn't take part in gets no reminder for them unless they
> set one on it themselves. (the answerer)

## Reasons

- Events vary more than chores (a dentist needs a day's notice, a match an
  hour), so a reminder per event earns its place.
- Whoever gets a reminder controls it, as tasks 0006 decided.

## Alternatives rejected

- **Each member's settings only, none per event:** one lead time can't fit
  both a dentist and a match.
- **The creator sets reminders for everyone, any time allowed:** the member
  who gets the reminder can't change it, and a free-time field is more form.
