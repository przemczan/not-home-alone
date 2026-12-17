# 0003: Quiet hours hold back push only; settings per type switch each channel

During a member's quiet hours nothing is pushed; the notification still lands
in the in-app list. Each member switches in-app and push per notification type.

- **Status:** Amended by [0009](0009-email-channel.md) (a third switch, email, held back by quiet hours too), 2026-12-17. Agreed 2026-12-12, in [Grilling: live updates per module, offline sync, push notifications and permissions](/tasks/58b88a5a-0d87-4d04-833f-4a1517304b6c).

## Context

Notifications have settings per type and quiet hours
([product 0011](../../product/decisions/0011-across-modules.md)). Reminders
are sent at their moment ([0002](0002-reminder-scheduling.md)). Admin alerts
are notification types too ([0001](0001-notifications-domain.md)).

## Decision

- **Quiet hours:** each member sets their own, off by default, in their own
  time zone.
- **During quiet hours** nothing is pushed. The notification still lands in
  the in-app list, unread, and isn't pushed later.
- **Per type:** for each notification type, each member switches in-app and
  push on or off.
- **Admin alerts** follow the admin's quiet hours and settings per type like
  any other type.

> Admin alerts (failed backup, low free space) follow the admin's quiet hours
> and per-type settings like any other type. Installation can ask for an
> exception later if it needs one. (the answerer)

## Reasons

- A reminder held until morning is stale; the in-app list keeps it.
- Quiet hours on by default could make a family miss reminders before they
  know the setting exists.

## Alternatives rejected

- **Held pushes sent together when quiet hours end:** a burst of stale
  reminders every morning.
- **Quiet hours on by default, 22:00–07:00:** silent reminders nobody chose.
