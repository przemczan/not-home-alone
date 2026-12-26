# 0010: Calendar scope

Which features the calendar ([0005](0005-calendar-module-name.md)) has now,
later and never: familyhub.pl's calendar plus a colour per member and an iCal
feed.

- **Status:** Amended by [0018](0018-outside-services-off-until-turned-on.md) ("Plan with AI" is no longer ruled out by privacy, and stays unbuilt), 2026-12-26. Agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl's calendar is in its [research note](../research/familyhub-calendar.md);
the candidates from other apps are in the
[comparison](../research/other-apps-comparison.md#calendar). How each feature
works is for the [calendar](../../calendar/README.md) domain.

## Decision

**Now**

- Day, week, month and list views, with a filter by member.
- A colour per member (Cozi, FamilyWall).
- An event holds a title, a start and an end or all day, a place, a
  description, a category and the members taking part.
- Daily, weekly, monthly and yearly repeats with an end; one occurrence, this
  and the following ones, or the whole series changed or deleted.
- Reminders by web push (Nextcloud).
- Birthdays as yearly events, shown as upcoming.
- Comments with @mentions; send an event to chat.
- A read-only iCal feed link per member, for the phone's own calendar (Cozi,
  TimeTree, Nextcloud).
- Subscribing to outside calendars by their iCal link, read-only
  ([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)). It was
  Later until 2026-12-24.

**Later**

- Surprise events, hidden from chosen members.
- Event memories: rating, feedback and photos after the event.
- Gift planning.
- CalDAV sync.

**Out**

- "Plan with AI".

## Reasons

- familyhub.pl's calendar covers a family's plans; a colour per member is the
  best-known family calendar pattern.
- The iCal feed puts family events on every phone before there is a mobile app.
- "Plan with AI" sends the family's plans to an outside AI service.

## Alternatives rejected

- **Leaner** (the feed, comments and birthdays later): birthdays and the feed
  are what families miss first.
- **Fuller** (surprise events and memories now): exceptions to who sees what,
  and photo storage, before the basics are proven.
