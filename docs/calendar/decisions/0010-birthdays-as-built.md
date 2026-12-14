# 0010: Birthdays as built

How birthdays were built: members' profile birthdays as virtual items, the
year of birth on hand-made Birthday events, and the Upcoming birthdays route
and screens.

- **Status:** agreed, 2026-12-14, in [Calendar: birthdays and Upcoming birthdays](/tasks/c8471903-f23b-415b-8b9c-2505708b04c3).

## Context

[0001](0001-birthdays.md) decides that a member's profile birthday shows by
itself and that anyone else's is a hand-made yearly event in the Birthday
category, both with "Turns {age}" in "Upcoming birthdays".
[accounts 0020](../../accounts-and-access/decisions/0020-profile-birthday.md)
keeps the birthday on the profile. [0008](0008-events-core-as-built.md) gives
the occurrences and [0009](0009-calendar-views-as-built.md) the views, which
left room for a birthday kind. The reminders and the iCal feed Tasks read
birthdays too.

## Decision

**Profile birthdays are virtual.** No row is stored. `ModuleMember` carries
`birthday: { day, month, year? } | null`
([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)),
and the calendar works its birthdays out from `members.list()` at read time.
A removed member isn't listed, so their birthday vanishes with them, and a
change in the profile shows at once. `domain/birthdays.ts` holds the rules:
`profileBirthdaySeries` turns members into birthdays, and `birthdayDatesIn`
gives the dates in a range, with 29 February falling on 28 February in a year
without it, as the yearly repeat does ([0008](0008-events-core-as-built.md)).
`turnsOn` gives the age on a date, or null without a year or under 1.
Birthdays are dates, the same in every time zone ([0004](0004-time-zones.md)).

**A stable id.** A profile birthday's id is `birthday-<memberId>`
(`profileBirthdayId`, `parseProfileBirthdayId`). The reminders use it as the
item id, and `itemVisibleTo` tells from it who sees the item. The feed uses
it as the UID. The calendar module's `index.ts` exports `listBirthdays`,
`profileBirthdaySeries`, `profileBirthdayId` and `parseProfileBirthdayId` for
those two Tasks.

**Year of birth on events.** `calendar_events.birth_year` is a nullable
integer (migration 0037). `validateBirthYear` allows it only with the Birthday
category, from 1900 up to the year the event starts, else 400
`birth-year-not-allowed`. `keptBirthYear` carries it through changes: kept on
a series change, dropped when the category leaves Birthday, copied when a
series is split and onto the rows of changed occurrences. A change with scope
`this` that gives a different year is refused, since one year of birth can't
differ between occurrences of the same person's birthday. Hand-made
occurrences carry `turns` from it.

**In the occurrences.** `GET /api/v1/calendar/occurrences` returns a
discriminated union on `kind`. Profile birthdays are `kind: "birthday"`
items: all-day, `startLocal` and `endLocal` both the date, with the member's
id, name and `turns`. Hand-made birthday occurrences stay `kind: "event"`,
with `turns`, so they open, edit and delete like any event. With "Only events
I take part in" (`takingPart`) profile birthdays stay in, because they belong
to the whole family; hand-made birthdays follow participation like any event.
The feed Task uses the same rule.

**Upcoming birthdays.** `GET /api/v1/calendar/birthdays?from&to` (view
right, at most 400 days, else 400 for the range) lists the birthdays by date,
then name: `upcomingBirthdaySchema`, a union on `source` of a profile
birthday and an occurrence of a hand-made Birthday event the caller sees. `listBirthdays` takes sources
bound to the caller's transaction (`{ events, members, timeZones }`), not a
raw transaction, so the feed and the reminders call it with their own.
`ListUpcomingBirthdays` checks the range with `checkedRange`
(`application/occurrence-range.ts`, shared with the occurrence list) and calls it.

**Read-only in the calendar.** A profile birthday can't be edited or deleted
there; it opens the member's profile, where it is changed.

**On the web.** The calendar's Upcoming birthdays panel shows the 5 nearest
birthdays within 365 days, as Today, Tomorrow or the date, with "Turns N".
"Show all" opens `/calendar/birthdays`, grouped by month for 12 months. "Add
birthday" opens `/calendar/new?category=birthday` for members with edit. The
Birthday category in the event form presets all-day and yearly and shows an
optional "Year of birth".

## Consequences

- Reminders and the feed need no storage for profile birthdays: they ask
  `listBirthdays` or `profileBirthdaySeries` and use the stable id.
- A birthday event's year of birth is its own column, so "Turns N" costs no
  parsing of the title or notes.
- A profile's year is as visible as accounts 0020 makes it; the calendar adds
  no new disclosure.
- The occurrences' union means clients must check `kind` before reading an
  item.

## Alternatives rejected

- **Storing a yearly event per member and keeping it in step with the
  profile:** it can drift, and a removed member's would need cleaning up.
- **Putting the year in the event's title or notes:** it can't be validated
  or shown as "Turns N" reliably.
