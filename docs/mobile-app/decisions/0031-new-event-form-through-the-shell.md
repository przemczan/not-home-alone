# 0031: A new event form through the shell

Another module's screen may open Calendar's new event form in its own dock,
filled in. Calendar offers it through a slot, the shell routes it, and the
screen's module never names Calendar. This is the app's side of the web's
[modules 0020](../../modules/decisions/0020-new-event-through-the-shell.md).

- **Status:** agreed, 2026-12-24, with the CTO, in [Chat on Android: family polls](/tasks/157ad274-d5f4-4169-a2e1-0f75ae2bd353).

## Context

A closed date poll in chat offers "Make an event"
([chat spec](../../chat/spec.md#polls)). Chat must not import Calendar, and the
poll's question may be from a private conversation. In the app the event form is
a panel of the dock ([0027](0027-one-dock-on-every-screen.md)), not a page with
an address as on the web.

## Decision

- **The slot** (`modules/NewEventSlot.kt`). `ModuleEntry.newEvent` has a
  `label`, an `icon`, `needs` (edit) and
  `form(request, navigator, snackbar, onClosed)`, which returns a `DockPanel?`,
  as `TodayAdding.form` does. Calendar fills it.
- **The request** is a `title` and a `start`: a day, or a day with a time, on the
  family's clock. Calendar cuts the title to an event's limit.
- **The shell routes it.** `rememberNewEvent()` (`shell/newevent/`) gives the slot
  of the first module open to the member with `needs`, else null.
- **The screen hosts the panel** in its own dock and keeps the request it opened
  with, since another request is another form. A question or a date is never in a
  route, a link or saved state.
- **An untouched form closes at once.** The title wasn't typed in the form, so
  nothing is lost. It asks once the member changes something.

## Alternatives rejected

- **The form as a pushed screen:** it rebuilds a working panel, and its route
  would hold a private question.
- **Extending `TodayAdding`:** it is ordered, worded and typed for Today's dock,
  so it would serve two purposes.
