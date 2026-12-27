# 0019: Theme and language are set per device

Theme is Auto, Light or Dark, kept on this phone. Language follows the
member's profile, and this phone can override it through Android's per-app
language. Notifications and push keep the profile's language.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now.

## Context

On the web, the theme is kept per browser
([design-system 0004](../../design-system/decisions/0004-light-and-dark-themes.md)),
and the language is a profile setting with an instance default
([product 0003](../../product/decisions/0003-ui-languages.md),
[architecture 0012](../../architecture/decisions/0012-translations.md)). The
server writes notifications and push in the profile's language. Android has a
dark theme setting and, from Android 13, a system screen that sets each app's
language.

## Decision

- **Theme** ([design](../design/new-design.html#settings)):
  - Auto, Light or Dark, in a sheet from Settings › This device. Auto, the
    default, follows the phone's dark theme and switches with it.
  - The choice is kept on this phone only, as the web keeps it per browser.
  - A tap applies the theme at once, without a restart.
- **Language** ([design](../design/new-design.html#settings)):
  - "Follow my profile", the default, shows the app in the profile's
    language, and changes when the profile changes on the web or on the
    phone.
  - A language chosen here applies to this phone only. Only languages the
    app is translated into are listed.
  - The app uses Android's per-app language (`AppCompatDelegate` locales,
    `LocaleManager` on Android 13 and later), so the system's app-language
    screen shows the same choice and changes it too. iOS's own setting for
    the app does the same ([0035](0035-sign-in-and-live-updates-on-ios.md)).
- **Notifications and push** keep the profile's language whatever this phone
  shows, as the server writes them.
- Signing out clears neither: both are the phone's, not the account's.

## Reasons

- A theme depends on the screen and the room, not the person: a phone at
  night and a laptop at work want different ones. The web already decided
  this for browsers.
- One profile language keeps the web, the phone and push in step for most
  families. The per-device override covers a shared tablet, or a member who
  wants the phone in another language than their notifications.
- Android's per-app language is what Android users already know, and using
  it keeps the system screen and the app's own setting from disagreeing.

## Alternatives rejected

- **Theme on the profile:** every device would change when one does, unlike
  the web.
- **Language per device only:** push would be in one language and the app in
  another with no way to tell which wins.
- **Our own language setting, not Android's:** the system screen on Android 13
  and later would show a choice the app ignores.
