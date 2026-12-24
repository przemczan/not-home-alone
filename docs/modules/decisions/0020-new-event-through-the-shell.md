# 0020: A new event form through the shell

Another module may open Calendar's new event form, filled in. Calendar offers it
through its web surface, the shell routes it, and the using module never names
Calendar.

- **Status:** agreed, 2026-12-22, with the CTO, in [Chat: family polls](/tasks/5f83c8bc-b99c-49ea-8c9b-2fabe1d26876).

## Context

A closed date poll in chat offers "Make an event"
([chat spec](../../chat/spec.md#polls)). Chat must not import Calendar
([0007](0007-no-module-dependencies.md),
[architecture 0004](../../architecture/decisions/0004-module-layers.md):
`web-layers`), as with the slots of
[0018](0018-item-actions-through-the-shell.md) and
[0019](0019-slots-offered-through-the-shell-and-the-platform.md). The title
given is the poll's question, which may be from a private conversation.

## Decision

- **The slot** (`apps/web/src/shell/surfaces.ts`). `WebSurface.newEvent` is a
  `NewEventSlot`: `labelKey`, `icon`, `needs: "edit"` and
  `target({ title, start })`, where `start` is a day, or a day with a time, on
  the family's clock. Calendar fills it.
- **The shell routes it.** `useNewEvent`
  (`apps/web/src/shell/new-event/use-new-event.ts`) gives the slot of the first
  module open to the member with `needs`, else nothing, so the action hides
  while Calendar is off or the member lacks edit on it.
- **The target** is `{ href, state }`, which the using module passes to
  `navigate` unchanged. `href` is the new event's address with `?date=` or
  `?start=`.
- **The title goes in the router's history state** (`newEventTitle`), never in
  the address. Calendar checks that it is a string and cuts it to the title
  limit; with no state the title is empty.
- **It is the usual form.** Nothing is made until the member saves it, and
  saving or closing it goes back to where it was opened.

## Reasons

- Calendar keeps the one form that makes events, with its checks and defaults.
- A module that names no other can be built and switched off on its own.

## Alternatives rejected

- **A dialog Calendar offers, opened over chat:** the form would have two homes.
- **`?title=` in the address:** a reload sends it to the server, whose request
  log keeps the URL, so an admin could read a private conversation's question.
  It would also stay in browser history and proxy logs, and the router's search
  parsing turns a title such as "2027" or "true" into a number or a boolean.
