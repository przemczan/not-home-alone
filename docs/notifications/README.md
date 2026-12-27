# Notifications

How a member hears of something with the app closed: the in-app list, web
push and later the mobile app's push, settings per type, quiet hours and
reminders.

- [spec.md](spec.md): channels, settings and quiet hours, reminders and admin alerts.

## Decisions

- [0001-notifications-domain.md](decisions/0001-notifications-domain.md): a platform domain of its own; in-app and web push; its "no email" is superseded by architecture 0020 and 0009.
- [0002-reminder-scheduling.md](decisions/0002-reminder-scheduling.md): reminders stored with their UTC moment and sent by one timer.
- [0003-quiet-hours-and-settings.md](decisions/0003-quiet-hours-and-settings.md): quiet hours hold back push only; in-app and push switched per type. Amended by 0009 (email too).
- [0004-delivery-as-built.md](decisions/0004-delivery-as-built.md): in-app list and delivery service; keys stored, not text; 90 days kept.
- [0005-web-push.md](decisions/0005-web-push.md): VAPID keys derived from `secret.key`; one subscription per session; queued sending; service worker.
- [0006-reminders-as-built.md](decisions/0006-reminders-as-built.md): reminders port and `nextReminders` hook; one timer; at most once, never over 15 minutes late.
- [0007-settings-as-built.md](decisions/0007-settings-as-built.md): settings per type and quiet hours in the member's own time zone, one gate. Amended by 0009.
- [0008-mobile-app-push.md](decisions/0008-mobile-app-push.md): the mobile app's push is web push to UnifiedPush, FCM's embedded distributor in the Play build, an APNs relay for iOS later.- [0009-email-channel.md](decisions/0009-email-channel.md): email is the third channel, off by default per type, to a confirmed address while a mail server is set; quiet hours drop it; a bounded queue, never retried; never chat.

## Research

- [mobile-push-delivery.md](research/mobile-push-delivery.md): FCM, APNs, UnifiedPush and how other self-hosted products relay push.

## Links

- [Docs index](../README.md)
- [product 0011](../product/decisions/0011-across-modules.md): notifications in the app and by web push, settings per type and quiet hours.
- [live-updates](../live-updates/README.md): the socket for open screens, and the permission filter notifications share.
- [modules](../modules/spec.md#the-module-contract): each module declares its notification types.
- [tasks](../tasks/spec.md#reminders), [calendar](../calendar/spec.md#reminders): who gets which reminder.
- [installation](../installation/README.md): when admin alerts fire.

## Open questions

None.

## The mobile app

How the native mobile app's push reaches phones from a self-hosted server is
answered by [0008](decisions/0008-mobile-app-push.md): UnifiedPush on
Android with no relay, which is built ([spec](spec.md#the-mobile-apps-push)), and
a publisher relay for iOS, which isn't. Until then the iOS app says that push
isn't available ([iphone-and-ipad.md](../mobile-app/iphone-and-ipad.md)).
