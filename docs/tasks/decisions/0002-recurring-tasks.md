# 0002: Recurring tasks keep a fixed schedule, one open copy at a time

A recurring task repeats every N days, weeks, months or years. The next copy
is made when the current one is marked done, dated by the schedule, so a
missed chore never piles up.

- **Status:** agreed, 2026-12-12, in [Grilling: tasks details](/tasks/6d9b992d-92b3-4002-b162-bd82dbfda045).

## Context

Recurring tasks are in now, adapted from Todoist and Cozi; chores tracked by
when they were last done (Grocy) and natural-language repeats come later
([product 0009](../../product/decisions/0009-tasks-scope.md)). familyhub.pl has
none ([research](../../product/research/familyhub-tasks.md#not-seen)).

## Decision

**Repeat rules**

- Every N **days**; every N **weeks** on chosen weekdays; every N **months**
  on a day of the month; every N **years**.
- It **ends** never, on a date, or after N times.

**The next copy**

- A series has **one open copy at a time**.
- The next copy is made **when the current one is marked done**, not when
  it is approved.
- Its due date is the **next schedule date after the later of the current
  copy's due date and today**. A chore done late doesn't leave overdue copies
  behind, and one done early doesn't bring the next one forward.
- **Undoing "done"** on a copy removes the next copy it made, as long as
  nobody has changed that copy yet.
- **Deleting** a copy asks whether to delete this one only or the whole
  series.

> Undoing "done" on a recurring task removes the next copy it made, as long
> as nobody has changed that copy yet. Deleting a recurring task asks whether
> to delete this one only or the whole series. (the answerer)

## Reasons

- The rules cover chores and bills, as Todoist and Cozi do, without a rule
  editor. They are a small part of iCalendar's RRULE.
- One open copy keeps "My tasks" short when a chore slips, and needs no job
  making copies on dates.
- Counting from the day it was done is the Grocy idea product 0009 put in
  later.

## Alternatives rejected

- **Only daily, weekly and monthly presets:** no "every 2 weeks" or "on
  Tuesdays and Fridays".
- **Full RRULE rules:** a rule editor a family's chores don't need.
- **Each copy made on its date by the server:** missed chores pile up as
  overdue copies.
- **The next due date counted from the day it was done (Todoist "every!"):**
  the later Grocy feature.
