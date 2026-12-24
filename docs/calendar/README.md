# Calendar

The Calendar module: the family's events, what happens when.

- [spec.md](spec.md): what an event holds, who sees it, birthdays, time zones, reminders, comments, the iCal feed, outside calendars, and who may do what.

## Decisions

- [0001-birthdays.md](decisions/0001-birthdays.md): birthdays come from members' profiles and from hand-made events.
- [0002-ical-feed.md](decisions/0002-ical-feed.md): the iCal feed holds what its member may see, or only events they take part in.
- [0003-feed-secret-link.md](decisions/0003-feed-secret-link.md): the feed's secret link lasts until it is replaced or ended.
- [0004-time-zones.md](decisions/0004-time-zones.md): events keep their own time zone, screens show the device's.
- [0005-reminders.md](decisions/0005-reminders.md): each member sets their own event reminders.
- [0006-edit-and-delete.md](decisions/0006-edit-and-delete.md): with view, a member comments, sets reminders and sends to chat; events may be private.
- [0007-recurrence-library.md](decisions/0007-recurrence-library.md): rrule-temporal works out repeats, on the event's wall clock.
- [0008-events-core-as-built.md](decisions/0008-events-core-as-built.md): the events core as built: storage, the occurrence key, scopes, permissions, problem answers and live events.
- [0009-calendar-views-as-built.md](decisions/0009-calendar-views-as-built.md): the day, week, month and list views as built: FullCalendar behind CalendarView, member colours and the filter, wall-clock times, the address, and no dragging.
- [0010-birthdays-as-built.md](decisions/0010-birthdays-as-built.md): birthdays as built: virtual profile birthdays, the year of birth on Birthday events, "Turns N", the upcoming-birthdays route and panel.
- [0011-reminders-as-built.md](decisions/0011-reminders-as-built.md): reminders as built: default settings, own reminders per series, birthday reminders, only each member's next moment stored, and what re-times them.
- [0012-comments-as-built.md](decisions/0012-comments-as-built.md): comments as built: they attach to the opened row, the `?occurrence=` key, the comment code copied into the module, and the shared web section.
- [0013-ical-feed-as-built.md](decisions/0013-ical-feed-as-built.md): the iCal feed as built: the token and its hash, the routes, the file and its ETag, VTIMEZONE blocks, the in-memory limits, log redaction, and what ends a link.
- [0014-outside-calendars.md](decisions/0014-outside-calendars.md): outside calendars by iCal link: who sees and changes them, the guarded fetch, files read in a worker, stored occurrences, the hourly refresh and the limits.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#features): the feature list.
- [Calendar module name](../product/decisions/0005-calendar-module-name.md) and [Calendar scope](../product/decisions/0010-calendar-scope.md): product ADRs; the module is "Calendar", and which features are in now, later and never.
- [familyhub.pl's calendar](../product/research/familyhub-calendar.md): research note on how familyhub.pl does it.
- [Other apps compared](../product/research/other-apps-comparison.md): feature-by-app table of other family-organizer apps and candidate features to adopt.
- [modules](../modules/README.md), [tasks](../tasks/README.md), [live-updates](../live-updates/README.md).

## Open questions

None yet. How reminders are delivered is in
[notifications 0002](../notifications/decisions/0002-reminder-scheduling.md); the profile
birthday, the family time zone and the feed's rate limit in accounts
[0020](../accounts-and-access/decisions/0020-profile-birthday.md),
[0021](../accounts-and-access/decisions/0021-family-time-zone.md) and
[0022](../accounts-and-access/decisions/0022-ical-feed-rate-limit.md).
