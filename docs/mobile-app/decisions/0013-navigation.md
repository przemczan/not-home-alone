# 0013: Navigation mirrors the web's phone bar, with system back

The app has the same bottom bar as the web on a phone: Today, Shopping,
Calendar, Chat and More, and More opens Tasks, Notes and Settings. Tab roots
carry the bell and the account avatar. Every other screen is pushed and goes
back with the system's back.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. The top bar's actions, bell and avatar and the floating action button are superseded by [0027](0027-one-dock-on-every-screen.md), and the active tab's accent pill by [0034](0034-calm-motion-and-loading.md), which also sets how screens change. The three modules between Today and More are the member's own by [0042](0042-each-member-picks-their-bar.md), proposed.

## Context

[design-system 0008](../../design-system/decisions/0008-phone-navigation.md)
set the web's phone navigation: a bottom bar with five destinations, More as a
sheet, and no More when four or fewer modules are on. The app uses Navigation
Compose with one graph per module ([0009](0009-di-and-navigation.md)). Android
gives every screen a back gesture, and from Android 14 a predictive back
animation.

## Decision

- **Bottom bar:** Today, Shopping, Calendar, Chat and More, each an icon and
  a label. The active tab has the accent pill. Unread counts show as a count
  badge. A count on Tasks, Notes or Settings puts a dot on More.
- **More** opens a bottom sheet with Tasks, Notes and Settings, each with its
  count. Tasks and Notes open as tab roots with More shown active.
- **Few modules:** switched-off modules leave the bar and the sheet. With four
  or fewer destinations left, each one is a tab and More goes
  (design-system 0008). The bar changes when the live update arrives.
- **Top bar, 56 dp:**
  - On a tab root, the title, then any screen action, the bell with its
    unread count, and the account avatar. Today shows the logo and the
    family name instead of a title
    ([design-system 0010](../../design-system/decisions/0010-family-name-screens.md)).
  - On a pushed screen, the back arrow, the title (with a second line where
    useful), then any actions and an overflow.
- **The bell** pushes the Notifications list. **The avatar** opens the
  account sheet: who is signed in, the family and the server, then Profile,
  Settings and Sign out. Settings can always be reached from there, with or
  without More.
- **Back:**
  - One back closes the topmost layer: the keyboard, then a sheet or dialog,
    then a pushed screen.
  - On a tab root other than Today, back goes to Today. On Today, it leaves
    the app; since [0035](0035-two-backs-leave-the-app.md) only the second
    time.
  - Predictive back is on (`enableOnBackInvokedCallback`). The leaving screen
    follows the finger.
  - The top bar's arrow is the same as one back.
- **Tabs keep their own back stack.** Switching tabs keeps each tab's place.
  Tapping the active tab again scrolls its root to the top, or pops to the
  root if a screen is pushed.
- **One floating action button per screen at most**, in the ink primary,
  for the screen's main "new" action.
- **Opening from a push notification** shows the item with its module's root
  under it in the back stack, so back stays inside the app.

## Reasons

- The same bar on the web and the phone means the same muscle memory on
  both.
- The bell and the avatar on every tab root keep notifications and the
  account one tap away, without a sixth tab.
- System back is what Android users reach for. An app that only offers its
  own arrow feels broken.
- Separate back stacks per tab keep a half-done task in one tab while the
  user checks another, as other Android apps do.

## Alternatives rejected

- **Settings as a fifth or sixth tab:** it is rarely used, and the bar holds
  five at most.
- **A navigation drawer:** every switch takes two taps, and the menu button is
  out of a thumb's reach (design-system 0008, option C).
- **One shared back stack across tabs:** back would jump between tabs in an
  order the user didn't choose.
