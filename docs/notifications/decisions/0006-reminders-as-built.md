# 0006: Reminders as built

The reminders table, the port modules write it through, the `nextReminders`
hook for repeating items, and the one reminder timer are built. A reminder is
sent at most once, never more than 15 minutes late, through the same delivery
as every notification.

- **Status:** agreed, 2026-12-13, in [Reminders table and the one reminder timer](/tasks/86335b76-7be5-4dff-a07a-952a1628efe7).

## Context

[0002](0002-reminder-scheduling.md) decided that modules store each
reminder's moment in UTC and one timer sends them.
[0004](0004-delivery-as-built.md) built the delivery every notification goes
through. No module stores reminders yet: Tasks and Calendar (parts 9 and 10)
plug in later, so a test module proves it all.

## Decision

**The table,** `reminders`: `id`, `family_id`, `module_key`, `item_id`,
`member_id` (no foreign key, as the platform sits below accounts and never
reads a module's tables), `type`, `moment` (milliseconds, UTC), `params`
(JSON, nullable), `link` (nullable) and `created_at`. It is indexed on
`(family_id, moment)` for the timer and on
`(family_id, module_key, item_id, member_id)` for a module's writes.

**The port,** `ModulePlatform.reminders`, writes in the module's own
transaction, as `ModuleDataContext.tx` does:

- `replaceForItem(tx, { moduleKey, itemId, memberIds?, reminders })` deletes
  the item's rows, or only those of `memberIds`, then inserts the new ones.
- `removeForItem(tx, { moduleKey, itemId, memberIds? })` deletes them.
- `replaceForItem` throws `ReminderRefusedError`, as a bug, for a type that
  is unknown, that is for admins, or that isn't `<moduleKey>.<name>` of that
  module; and for an invalid moment, a link that isn't an app path, or a
  member outside `memberIds`.
- After a write the port tells the timer the earliest moment written, so it
  wakes early. It tells before the commit: a rollback only wakes the timer for
  nothing, as the timer reads the table when it wakes.

**The hook,** `nextReminders?(context)` on `ModuleNotificationType`, with
`tx`, `familyId`, `itemId`, `memberId` and `after`. It answers the member's
reminders for the item's next occurrence, each after `after`; a one-off or
deleted item answers none.

**The timer,** `ReminderTimer`, one in the server process, built by
`createNotificationsPlatform`:

- `start()` runs what is due at once, which applies the 15-minute rule to
  what a restart left, then schedules. The server starts it after the hourly
  chores and awaits `stop()` on close, which clears the timer and waits for
  the run in progress.
- It sets one `setTimeout` for the earliest reminder, at most 60 seconds away,
  so it checks every minute in any case. `nudge(moment)` sets it earlier, and
  never later nor more than 60 seconds away. The timer doesn't keep the process alive.
- A run never overlaps another. It reads the due rows earliest first, 200 at
  a time, and reads again at once after a full batch.
- For each row, in one transaction: delete the row; then, if the type has
  `nextReminders` and the member has no other row of the item left, store the
  hook's answer with `after` = the later of the row's moment and 15 minutes
  ago. Moments at or before `after` are ignored, so it can't loop. A hook that
  throws, or answers what the port would refuse, is logged and nothing is
  stored.
- After the commit: a row more than 15 minutes late is counted as dropped;
  the others go to delivery, for that member and item, with the row's params
  and link. The dropped count is logged once per run.
- A row of a type no module declares any more is deleted, with a warning.
- A row whose transaction fails is logged and left for the next run, so it
  can't hold up the others. A delivery that fails is logged; its row is gone
  already.

**Deleting.** Removing a member deletes their rows, and deleting a module's
data deletes its rows, in those transactions, with their notifications.

## Decisions taken while building

- **The 15-minute cutoff applies at all times,** not only after a restart: no
  reminder is ever sent more than 15 minutes late, as a late reminder is worse
  than a missed one ([0002](0002-reminder-scheduling.md)). While the server
  runs, only a stall makes one that late.
- **At most once.** The row is deleted, and the next occurrence stored, before
  delivery. A crash in between loses that one reminder and never sends it
  twice.
- **A skipped reminder of a repeating item still stores the next
  occurrence,** so a repeating chore keeps reminding once the module is back
  on or the item is visible again. The skipped one isn't caught up
  ([modules 0003](../../modules/decisions/0003-switching-at-run-time.md)).
- **Deleted items:** the module removes their rows in its delete transaction;
  `itemVisibleTo` and `nextReminders` are the safety net.
- **Skipping is delivery's:** the timer doesn't check the member's view
  itself. Delivery already checks that the module is on, the permission isn't
  none and `itemVisibleTo` is true, so a reminder is filtered exactly like any
  notification.

## Update

2026-12-13, in [Tasks: reminders](/tasks/3a2b4943-282a-4a6c-84cb-0231c9606c0d):
Tasks, the first module to store reminders, deliberately declares no
`nextReminders`, as each repeating copy is its own task
([tasks 0012](../../tasks/decisions/0012-reminders-as-built.md)). The hook
stays for items that repeat inside one item, such as birthdays.

## Alternatives rejected

- **Send, then delete:** a crash after sending sends it again at the next
  start; a duplicate reminder is worse than a lost one.
- **One timer per reminder:** thousands of timers, all lost and rebuilt at a
  restart, for what one timer and an index do.
- **Store every occurrence of a repeating item ahead:** unbounded rows, and
  every change rewrites them.
