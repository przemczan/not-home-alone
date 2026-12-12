# 0008: Offline shopping changes merge field by field, the last received winning

The server applies offline changes field by field, the change it receives last
winning, except that a second tick keeps the first. Changes that no longer
apply are dropped and shown to the member.

- **Status:** agreed, 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

Offline adds, ticks and item edits are sent in order on reconnect
([0007](0007-shopping-list-offline-queue.md)). Meanwhile other members may
have changed, ticked, deleted or cleared the same items, made the list
private or archived it, or the member may have lost edit. Ticking off records
who bought it and when
([shopping-list spec](../../shopping-list/spec.md#items)). A device's clock
can't be trusted.

## Decision

- **Fields:** name, quantity, unit, category and note merge field by field;
  the change the server receives last wins.
- **Tick on tick:** a tick on an item someone already ticked keeps the first
  tick, with its buyer and time.
- **Untick:** an untick follows the same rule as the fields: the change the
  server receives last wins, even on an item someone else ticked meanwhile.
- **Dropped:** a change is dropped when its item was deleted or cleared
  meanwhile, when its list is now private to someone else or archived, or
  when the member no longer has edit. The member sees "N offline changes
  couldn't be applied", with the items.
- **New items** are always added, never merged with an item of the same
  name.

> An untick sent from offline on an item someone else ticked meanwhile follows
> the same rule: the change the server receives last wins. Only tick on tick
> keeps the first. (the answerer)

## Reasons

- Simple and predictable, and nothing is lost silently.
- The order the server receives changes in needs no trust in device clocks.
- Two members buying the same thing should keep who bought it first.
- Merging by name can add up quantities the members meant differently.

## Alternatives rejected

- **A new item merges into an unticked same-name item, adding quantities:**
  "milk 1" and "milk 2" may mean the same carton.
- **A version check as notes 0003:** a question in the shop for every item
  touched meanwhile.
