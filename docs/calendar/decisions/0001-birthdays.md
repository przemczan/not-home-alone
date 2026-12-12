# 0001: Birthdays come from members' profiles and from hand-made events

A member's birthday comes from their profile and shows on the calendar by
itself; anyone else's birthday is a hand-made yearly event.

- **Status:** agreed, 2026-12-12, in [Grilling: calendar details](/tasks/37fe0ed1-ba53-4a7e-8a19-9cd7fa435b68).

## Context

The calendar has birthdays as yearly events, shown as upcoming
([product 0010](../../product/decisions/0010-calendar-scope.md)). familyhub.pl
shows "Upcoming Birthdays" with "Turns {age}", but where they come from was
not seen ([research](../../product/research/familyhub-calendar.md#not-seen)).
A member's profile has no birthday yet
([accounts 0013](../../accounts-and-access/decisions/0013-profile-and-avatar.md)).

## Decision

- **A member's birthday:** an optional birthday on their profile, a day and
  month with an optional year. It shows on the calendar by itself as a
  yearly all-day event.
- **Anyone else's birthday** (grandma, a friend): a hand-made yearly event in
  the "Birthday" category.
- Both show in **"Upcoming birthdays"**, with "Turns {age}" when the year is
  known.
- A profile birthday is changed in the profile only. It can't be edited or
  deleted from the calendar; it is hidden only by the profile's own rules.
- A profile birthday's day and month show to every member. Whether the year
  shows, and who sets a Child's birthday, are asked in
  [accounts-and-access](../../accounts-and-access/README.md#open-questions).

> The day and month show to every member; whether the year shows, and who
> sets a Child's birthday, go to accounts-and-access as you propose. A profile
> birthday can't be edited or deleted from the calendar, only hidden by the
> profile's own rules. (the answerer)

## Reasons

- Members' birthdays never need typing in, and never drift from the profile.
- The family can still keep the birthdays of people who aren't members.

## Alternatives rejected

- **Hand-made only:** every member's birthday typed in again, and out of step
  with the profile.
- **Profile only:** no birthdays for grandparents and friends.
