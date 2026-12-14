# Notifications

How a member hears of something with the app closed: the in-app list, web
push and later the mobile app's push, settings per type, quiet hours and
reminders.

- [spec.md](spec.md): channels, settings and quiet hours, reminders and admin alerts.

## Decisions

- [0001-notifications-domain.md](decisions/0001-notifications-domain.md): a platform domain of its own; in-app and web push, no email.
- [0002-reminder-scheduling.md](decisions/0002-reminder-scheduling.md): reminders stored with their UTC moment and sent by one timer.
- [0003-quiet-hours-and-settings.md](decisions/0003-quiet-hours-and-settings.md): quiet hours hold back push only; in-app and push switched per type.
- [0004-delivery-as-built.md](decisions/0004-delivery-as-built.md): in-app list and delivery service; keys stored, not text; 90 days kept.
- [0005-web-push.md](decisions/0005-web-push.md): VAPID keys derived from `secret.key`; one subscription per session; queued sending; service worker.
- [0006-reminders-as-built.md](decisions/0006-reminders-as-built.md): reminders port and `nextReminders` hook; one timer; at most once, never over 15 minutes late.
- [0007-settings-as-built.md](decisions/0007-settings-as-built.md): settings per type and quiet hours in the member's own time zone, one gate.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product 0011](../product/decisions/0011-across-modules.md): notifications in the app and by web push, settings per type and quiet hours.
- [live-updates](../live-updates/README.md): the socket for open screens, and the permission filter notifications share.
- [modules](../modules/spec.md#the-module-contract): each module declares its notification types.
- [tasks](../tasks/spec.md#reminders), [calendar](../calendar/spec.md#reminders): who gets which reminder.
- [installation](../installation/README.md): when admin alerts fire.

## Open questions

None.

## Later: mobile app

The native mobile app is out of scope for now, and web push is decided
([0001](decisions/0001-notifications-domain.md)). This question is left for
whatever Initiative builds the native app
([build plan](../build-plan.md#left-for-later)):

- How does the native mobile app's push reach phones from a self-hosted server, when Apple's and Google's push need the app publisher's keys: a relay run by the publisher, or UnifiedPush?
