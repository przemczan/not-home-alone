# 0036: Picking rows to delete

"Select items" in a list's options turns the open screen into one to pick rows
on, with Delete on the dock's wide button.

- **Status:** agreed, 2026-12-27, asked for in [Improvements](/tasks/7318ee0c-fd8b-4075-b7f7-812d7799f8e7).

## Context

Deleting several items of a shopping list took opening each one. Clearing the
bought items only covers those already bought.

## Decision

- Picking starts from the list's options, not from holding a row: holding
  already opens the row's options, everywhere in the app.
- A tap anywhere on a row picks it, and a check at the row's end shows it. The
  circle at the start goes, as it only ever means done.
- The dock has a cross, the red wide button that says how many it deletes, and
  "Select all" above it. The status line says how many are picked.
- Every section shows all its rows, Bought included, so "Select all" never
  picks a row the member can't see.
- Only what the member may delete can be picked. Other rows are quiet and say
  why.
- Deleting asks once for all of them, since others may have added some, and
  then offers Undo as deleting one item does.
- Picking ends with the cross, Back, the header's arrow or the delete, and by
  itself once the connection goes or nothing is left to delete.

## Rejected

- **Holding a row to start picking**, as Android's own apps do: it would take
  the shortcut to the row's options away.
- **Checkboxes at the row's start:** next to the circles of the same list they
  read as ticking an item off.
