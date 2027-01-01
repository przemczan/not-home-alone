# 0032: Outside calendars are outlined

Filled belongs to a person, outlined comes from outside. This adds the rule to
the [UI guidelines](../ui-guidelines.md#8-look).

- **Status:** agreed, 2026-12-24, with the design of [Calendar on Android: add outside calendars and show their events](/tasks/4d4ee2a3-2d60-4909-81ca-5e672114232b)
  ([design](../design/new-design.html#calendar)).

## Context

Member colours show only on people and what belongs to them. The server gives
each outside calendar one of the same eight colours
([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)), and its
events stand next to members' events. A filled one would read as someone's.

## Decision

- **Outside events are drawn with an outline**, the rss icon and the calendar's
  name, in every view and on Today. A week's block has room only for the outline,
  the event's title and the icon, and a screen reader says the calendar's name. A
  date in the month has only a hollow square, and the day's events are listed
  under the grid.
- **The calendar's mark is a square** with the rss icon, where a member's round
  face would be.
- **The same eight colours stay available.** The rule is about a calendar's mark
  and its events. The colour picker shows its usual filled swatches.

## Alternatives rejected

- **A second palette:** sixteen colours can't be told apart in a 6 dp dot.
- **One grey for all:** a family with several calendars couldn't tell them apart.
- **The icon alone on a tinted block:** in the month and the week it would still
  read as a member's.
