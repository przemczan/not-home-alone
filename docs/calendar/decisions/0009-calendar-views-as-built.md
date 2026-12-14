# 0009: The calendar views as built

How the day, week, month and list views were built on FullCalendar 7: what
the later Calendar Tasks (birthdays, comments, reminders) build on.

- **Status:** agreed, 2026-12-14, in [Calendar views: day, week, month and list](/tasks/864952bf-be03-4057-b2c1-53a55bd268c9).

## Context

The spec ([An event](../spec.md#an-event), [Time zones](../spec.md#time-zones))
asks for day, week, month and list views with a filter by member and a colour
per member. [design-system 0011](../../design-system/decisions/0011-fullcalendar-views.md)
picks FullCalendar 7, restyled to the tokens and wrapped in a design system
component. [0004](0004-time-zones.md) shows times in the device's zone with a
switch to family time, and [0008](0008-events-core-as-built.md) gives the
occurrences, the occurrence key and the edit rules the views use.

## Decision

**Packages.** `packages/design-system` depends on `@fullcalendar/react`
7.1.5 and its peer `temporal-polyfill` 1.0.9, both pinned exactly. Their
`license` fields, and those of the packages they bring (`@fullcalendar/core`,
`@full-ui/headless-calendar`), are all MIT. Only the standard plugin subpaths
`/daygrid`, `/timegrid`, `/list` and `/interaction` are used. There is no
scheduler (paid or AGPL), theme package, Luxon or moment plugin, or locale
file: dates and words come from `Intl` and the app's own translations.

**One importer.** `CalendarView`
(`packages/design-system/src/components/CalendarView/`) is the only code
that imports FullCalendar. The adherence lint refuses `@fullcalendar/*`,
`@full-ui/*` and `temporal-polyfill` in `apps/web/src`, as it does Tiptap.
Its props are the view (`day`, `week`, `month`, `list`, mapped to
`timeGridDay`, `timeGridWeek`, `dayGridMonth` and `listMonth`), the date,
`now`, the locale, the words (`labels`), `compact`, the events, and the
callbacks `onRangeChange`, `onEventOpen`, `onDayPick` and `onSlotPick`.
The screen draws its own toolbar (`headerToolbar: false`). Weeks start on
Monday (`firstDay: 1`), and days and slots can be picked only when
`onSlotPick` is given. A tap picks them, through `dateClick` and the day
links; FullCalendar's drag-to-select (`selectable`) stays off.

**Styling.** FullCalendar 7's `*Class` options take the design system's
token classes, and event content is our own markup: the member's tint, text
tone and a bar in its strong tone, the time, and a lock for a private event.
The member classes are spelled out per colour, as `Avatar` does, so the
class scan finds them. Today is marked in the accent colour.
`calendar-view.css` imports FullCalendar's skeleton CSS into
`layer(fullcalendar)` and maps its few variables (z-indexes) to token
aliases. The skeleton holds only layout (flex rows, sticky headers, event
stacking), each rule `!important`, and no colour or type, so everything
visible comes from the token classes and both themes follow the aliases. `theme.css` imports it once, through
`scripts/build-tokens.ts`; screens import no CSS. Rows are 44 px
([design-system 0006](../../design-system/decisions/0006-touch-and-text-sizes.md)).

**CSP.** FullCalendar positions and sizes its parts through React `style`
props. These are set through the CSSOM, which `style-src 'self'` allows.
`test/csp-safe.test.tsx` makes a narrow exception for them: only inside
`[data-nha-calendar]` and FullCalendar's "+N more" popover, and only the
properties it lists. Every other inline style still has to be a custom
property. The e2e specs check for no CSP violations on every view.

**Time zones: wall clock in UTC.** The views run with `timeZone: "UTC"` and
get wall-clock strings (`YYYY-MM-DDTHH:mm`), never moments.
`occurrence-view.ts` turns each occurrence's `startsAt`/`endsAt` into the
wall clock of the zone shown (`useShownTimeZone`) with
`Intl.DateTimeFormat`, and `now` the same way. Switching to family time
redraws the views with no time-zone plugin and whatever the browser's own
zone. All-day events keep their dates; the stored inclusive end gets one day
added, as FullCalendar's end is exclusive. Only items of `kind === "event"`
are drawn, so birthdays can bring their own mapping.

**Colours and the filter.** An event shows the colour of its first
participant in family order (the order members were added), with a dot for
each participant. With nobody taking part it shows its owner's colour. For
this, occurrences now carry `ownerId` (contract and OpenAPI). The member
filter keeps an event when a picked member takes part, or owns it when
nobody takes part; several members may be picked. "Only events I take part
in" asks the server with `takingPart=true`.

**The address.** `/calendar?view=month|week|day|list&date=YYYY-MM-DD&members=<id>,<id>&mine=1`
(`calendar-search.ts`, read with zod). Left out, the view is the month and
the date today in the zone shown. A bad part is dropped alone. Moving
through the views replaces the history entry, so Back from an event returns
to the same view. `members` is kept as one comma-separated string and
`mine` as `1`, as the router writes the search back.

**Fetching.** `onRangeChange` gives the range FullCalendar shows. The
occurrences are fetched for it with `keepPreviousData`, under the
`["calendar", "occurrences", …]` key, so the live events refetch every open
range. The list view's range is its calendar month.

**Opening and making.** Tapping an event opens
`/calendar/events/<id>?at=<occurrence key>`. With edit, picking a time slot
opens `/calendar/new?start=YYYY-MM-DDTHH:mm`, on the family's wall clock,
and picking a day opens `?date=YYYY-MM-DD`; the form fills them in. With view
only, picking does nothing and "New event" isn't shown. Day picking uses
FullCalendar's day links, which the keyboard reaches. Slot picking in the
week and day views is by pointer only; the keyboard makes an event with
"New event".

**No drag or resize.** `editable` is off. An event is moved through Edit and
its scope dialog ([0006](0006-edit-and-delete.md)), which asks which
occurrences change. Dragging, with the same dialog after the drop, is
possible later work.

**Phone.** Below `md` the month view is `compact`: each day shows a dot per
member colour of its events, each colour once and at most four. Tapping a day picks it (the address's `date`)
and lists its events under the grid. Week and day stay time grids, whose
headers are short at every width: the weekday and the day's number.

**Words.** The locale is `i18n.language`. Every word comes from
`calendar.json` (`views.*`, `toolbar.*`, `filter.*`, `grid.*`, `allDay`,
`more`, `noEvents`), in English and Polish, through `labels`.

## Consequences

- Birthdays, comments and reminders add to these views without touching
  FullCalendar: a new item kind maps itself to `CalendarViewEvent`.
- A FullCalendar update is checked against the CSP exception's property list
  and the skeleton CSS layer.
- Moving an event takes a few more taps than dragging would.
