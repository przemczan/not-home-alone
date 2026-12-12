# 0016: A failed daily backup or copy alerts admins once a day, until one works

A failed daily snapshot, or a failed or skipped copy off the server, sends
admins a "Backup failed" alert with the reason. Once the next one succeeds,
they get "Backups work again".

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

Alerts reach admins as platform notification types, in the app and by web
push, with no email. Installation decides when they fire
([notifications 0001](../../notifications/decisions/0001-notifications-domain.md)).
The daily snapshot and its copy off the server run in the app process
([0007](0007-backups.md)). The likely failure is a USB disk or NAS share that
is unplugged or unmounted.

## Decision

- **"Backup failed"** fires on each failed daily snapshot, and on each failed
  or skipped copy off the server, with the reason: target missing, not
  mounted, not writable, or out of space.
- **Once per failed day:** each failed daily run sends one alert, never one
  per retry.
- **"Backups work again"** goes out once the next daily snapshot and its copy
  succeed after a failure.
- **Manual and pre-update backups:** a failure shows where the backup ran
  (Settings or the command, the update's result) and sends no alert.
- **While the last one failed:** Settings › Backups
  ([0015](0015-backups-screen.md)) and each admin's Today show an Alert.
- **Delivery:** both are platform notification types, for admins only. The
  notifications domain delivers them, with its in-app list, web push,
  per-type settings and quiet hours
  ([notifications spec](../../notifications/spec.md#admin-alerts)).

> Register 'Backup failed', 'Backups work again' and 'Free space low' as
> platform notification types in the notifications domain (admins only).
> Don't define delivery here. (the answerer)

## Reasons

- A copy that silently stops is the failure a family would otherwise find
  only on the day it needs a restore.
- One alert a day is enough to act on, and doesn't train the admin to ignore
  it.
- A manual or pre-update backup has someone watching it already.

## Alternatives rejected

- **Also email the admin:** notifications has no email channel
  ([notifications 0001](../../notifications/decisions/0001-notifications-domain.md)).
- **Alert only after 2 failed days in a row:** a day's photos and messages
  can be lost without a word.
