# 0011: FullCalendar 7 for the calendar views, restyled to the tokens

The calendar's day, week, month and list views use FullCalendar 7's
MIT-licensed standard packages, restyled to the design system's tokens.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).

## Context

The calendar needs day, week, month and list views, with a filter by member
and a colour per member
([product 0010](../../product/decisions/0010-calendar-scope.md)). The
[library research](../research/calendar-and-editor-libraries.md#calendar-views)
compared FullCalendar 7, Schedule-X and react-big-calendar against building
the views. It recommended building them, with FullCalendar as the fallback.

## Decision

- **FullCalendar 7**, through `@fullcalendar/react`, with the standard
  packages only. These are MIT. The paid scheduler packages are not used.
- **Restyled to the tokens:** its theme's CSS variables are set from the
  design system's aliases, so the views follow the accent, the member
  colours ([0007](0007-member-colours.md)), both themes and the sizes
  ([0006](0006-touch-and-text-sizes.md)).
- It is **wrapped in a design system component**, so screens never import
  FullCalendar directly. The wrapper is the one place FullCalendar's
  styles come in; how they meet the "no extra `.css` imports" lint rule is
  settled when the calendar is built.
- **Phone first:** the month view shows dots in member colours, with the
  chosen day's events listed below, as in the
  [brand preview](../research/brand-preview.html#screens).
- The server expands repeats, and FullCalendar draws the occurrences it is
  given.

## Reasons

- It is mature: every needed view, time zones, and drag and drop when it is
  wanted, maintained for years.
- Restyling a proven calendar costs less than building and maintaining a
  week view's time grid and overlap layout.

## Alternatives rejected

- **Build the views in the design system:** the closest fit to the tokens
  and the lint rules, but a time grid is a lot of work to build and keep.
- **Schedule-X:** the free core lacks a clear list view, and its premium
  line decides what stays free.
- **react-big-calendar:** weakest on touch and accessibility, and slow to
  change.
