# 0002: Reminders are stored with their moment and sent by one timer

Modules store each reminder's moment in UTC in a reminders table. One timer
sends them when due, checking again that the member may still see the item.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

Each member sets one reminder for tasks given to them
([tasks 0006](../../tasks/decisions/0006-reminders.md)); in the calendar,
up to 3 per event plus birthday reminders, at the event's real moment
([calendar 0005](../../calendar/decisions/0005-reminders.md),
[calendar 0001](../../calendar/decisions/0001-birthdays.md)). Tasks and
events repeat, and may be changed, made private or deleted. A switched-off
module's reminders are skipped, not caught up later
([modules 0003](../../modules/decisions/0003-switching-at-run-time.md)). The
server is one process on SQLite
([architecture 0002](../../architecture/decisions/0002-sqlite-database.md)).

## Decision

- **Moment:** the module works out each reminder's moment in UTC: the
  calendar from the event's real time and zone, a task reminder from the
  member's own time zone.
- **Reminders table,** in the notifications domain: member, notification
  type, item, moment.
- **Timer:** one timer in the server process wakes at the next due reminder,
  and checks every minute.
- **Changes:** when a task or event changes, its module replaces that item's
  rows in the same transaction.
- **Repeats:** only the next occurrence's reminders are stored; the next is
  stored when one fires. Birthday reminders follow this rule: only the next
  year's is stored.
- **When it fires:** the member's view on the item is checked again. If the
  item has gone private or been deleted since, the reminder is skipped. A
  switched-off module's reminders are skipped.
- **After a restart:** reminders up to 15 minutes late are sent; older ones
  are dropped.
- Quiet hours and settings apply as for every notification
  ([0003](0003-quiet-hours-and-settings.md)).

> Check the member's view on the item when the reminder fires, not only when
> it is stored: if the item has gone private or been deleted since, skip it.
> Birthday reminders follow the repeating-item rule (only the next year is
> stored). A task reminder's time is in the member's own time zone.
> (the answerer)

## Reasons

- A table with the next moment is cheap on SQLite and survives a restart.
- Storing only the next occurrence keeps repeats small.
- After a long outage, a late reminder is worse than a missed one.

## Alternatives rejected

- **A job every minute recomputes every reminder, with no table:** repeats
  and time zones worked out again every minute.
- **An outside scheduler (cron calling an endpoint):** one more part to
  install, for what one timer does.
