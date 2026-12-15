# 0020: Ask for notification permission in context

The app asks for notifications once, in a sheet over Today after the first
sign-in, with real examples, before Android's own dialog. After that it asks
only when the member asks, from Settings › Notifications.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the [design](../design/mobile-app.html) approved at its Review Design gate.

## Context

From Android 13 an app needs the `POST_NOTIFICATIONS` runtime permission to
show notifications. Android shows its dialog at most twice; after a second
"Don't allow" only the system settings can turn notifications on. Push
reaches the app through UnifiedPush, with Google's part only in the `play`
flavor ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md),
[0011](0011-play-and-fdroid-flavors.md)).

## Decision

- **When:** once, after the first sign-in on this phone, as a sheet over
  Today ([1.7](../design/mobile-app.html#s-signin-notify-ask)). It is never
  asked during sign-in or on the first screen.
- **What the sheet says:** "Get notified when…" with three notification types
  the member can receive, and that they choose which and set quiet hours in
  Settings › Notifications. "Turn on notifications" (primary) and "Not now"
  (ghost).
- **Turn on** opens Android's `POST_NOTIFICATIONS` dialog
  ([1.8](../design/mobile-app.html#s-signin-notify-system)). "Allow" registers
  the phone for push at once.
- **Not now**, a swipe down or back closes the sheet, and the app doesn't ask
  by itself again. Settings › Notifications offers "Turn on notifications"
  from then on.
- **After "Don't allow"**, Settings › Notifications shows the "Turned off in
  Android settings" alert with "Open Android settings", which opens the app's
  notification page there ([5.2](../design/mobile-app.html#s-settings-notifications)).
  The app checks again when it comes back to the front.
- **The per-type switches** stay usable while Android blocks notifications:
  they are the member's settings for every device.
- **No sheet** on Android 8 to 12, which need no permission, nor on the
  F-Droid build with no UnifiedPush distributor installed: there Settings ›
  Notifications explains that push needs one, such as ntfy.

## Reasons

- A member who has seen the app and what it notifies about is more likely to
  say yes, and Android gives only two chances.
- Our own sheet first means "Not now" costs nothing: the system dialog's
  chances are kept for when the member wants notifications.
- Settings is where a member looks for notifications later, so the way back
  lives there.

## Alternatives rejected

- **Android's dialog at first start:** it comes before the member knows what
  the app does, and a "Don't allow" there is hard to undo.
- **Asking again after some days:** it nags; the member already said not now.
- **Asking at the first event that would notify:** there is no screen to ask
  on when it happens, as the notification is what would tell the member.
