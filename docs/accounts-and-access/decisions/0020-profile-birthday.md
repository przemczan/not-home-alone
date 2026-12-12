# 0020: A birthday's year shows to everyone when given; a Child or a Parent sets it

The profile birthday's year, when given, shows to every member as "Turns N".
Leaving it out hides it. A Child's birthday is set by the Child or any
Parent.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

The profile gets an optional birthday, a day and month with an optional
year. The day and month show to every member, and the calendar shows
"Turns {age}" when the year is known
([calendar 0001](../../calendar/decisions/0001-birthdays.md)). A Parent edits
a Child's profile ([0012](0012-parent-manages-child.md)).

## Decision

- **The year**, when given, shows to every member who sees the birthday, as
  "Turns N" on the calendar. A member who doesn't want their age shown
  leaves the year out.
- **A Child's birthday** is set and changed by the Child, or by any Parent,
  in the Child's profile. Admins set anyone's, as for any profile field.

## Reasons

- One rule and no extra switch, since the year is already optional.
- A Parent sets a young child's birthday; an older Child fills in their own.

## Alternatives rejected

- **Year seen only by the member, Parents and admins:** a second visibility
  rule for one field, and "Turns N" shown to some members only.
- **Only a Parent sets a Child's birthday:** an older Child can't fill in
  their own profile.
