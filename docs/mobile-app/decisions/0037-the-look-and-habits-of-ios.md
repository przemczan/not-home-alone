# 0037: The look and habits of iOS

The iPhone app keeps the approved design and takes iOS's habits where they are
the phone's own: the swipe back, the time wheels, the theme of the status bar
and the keyboard, and the cover over secrets in the app switcher.

- **Status:** agreed, 2026-12-27, in [iOS look and habits](/tasks/5235a164-f9c1-4977-b5b4-28d09af9ee91).

## Context

[0033](0033-ios-app.md) left stand-ins for the date and time pickers, for
hiding secrets and for the status bar. The design in the
[UI guidelines](../ui-guidelines.md) is one for both phones, and Compose draws
every screen, so what iOS gives its own apps for free has to be asked for.

## Decision

The rules a screen follows are in
[On an iPhone](../ui-guidelines.md#11-on-an-iphone). Behind them:

- **The window** is UIKit's, with a root controller of ours
  (`AppViewController`) around Compose's. iOS asks only the root how the status
  bar looks, and SwiftUI's root can't be told.
- **The theme** set in the app is set on the window, so the status bar, the
  keyboard and the system's sheets follow it. Android's system bar icons follow
  it as well now; they followed the phone's before. On Android 8 and 9 the
  navigation bar still follows the phone, as its backdrop does.
- **Swiping back** drives the same back handlers as Android's gesture, so each
  layer and the question about unsaved changes are the shared code's. Back by
  gesture shows our own 200 ms fade ([0034](0034-calm-motion-and-loading.md)) on
  both phones. The library's own would slide the screens. On Today a swipe does
  nothing: iOS has no Back that leaves an app, so "Press Back again to exit"
  ([0035](0035-two-backs-leave-the-app.md)) is Android's only.
  While a member writes in the page itself, such as a note's text, one swipe
  leaves the screen with its keyboard, and the note is saved. Android puts its
  keyboard away first by itself.
- **The keyboard:** the shared screens make room for it. Compose's own way on
  iOS, which moves the whole view, is off.
- **Time** is picked on iOS's wheels, in a sheet with Cancel and Done. **Days**
  are picked in the app's own month, on Android too, so the shared picker no
  longer offers a date.
- **Secrets:** `SecureWindow` covers the window whenever the app isn't active.
- **Text size** and **Reduce Motion** are read from the phone, and the screen is
  kept on through `idleTimerDisabled`. Only the in-app updater keeps it on, and
  that isn't on iOS.

## The proof

`LookAndHabitsJourney` in the app's UI tests runs after signing in to a real
server, on GitHub's `macos-26` image with Xcode 26.4.1. All of it passed in
[the run](https://github.com/przemczan/not-home-alone/actions/runs/52116823078)
on 2026-12-27:

- a swipe from the left edge closes a panel, then the screen under it;
- the event form's dock stays above the keyboard, and the first swipe puts the
  keyboard away;
- a time is set on the wheels;
- a swipe on a changed form asks about the unsaved changes, and a swipe on the
  question returns to the form;
- the dark theme reaches the status bar;
- the setup key of an authenticator app is covered in the app switcher;
- at the phone's largest text, Today and its dock still fit.

**Apple's accessibility audit** ran on Today, Shopping, Calendar, Chat, More and
Settings. It reported nothing about contrast, clipped text or text size. What it
did find is left as it is:

- the status line under a title is "too small to tap" on five screens. Nothing
  there is tapped: it is read aloud when it changes;
- the heading and the row of Settings that lie behind the dock have no
  description. Compose seems to leave out text that something covers, as the
  rows in sight all have theirs. How VoiceOver treats such a row is to be tried
  on a phone, below;
- More has text that screen readers don't get. Every word in the panel has its
  description, so this is most likely the page behind it, which is hidden from
  them on purpose while a panel is open.

## To try with VoiceOver on a real iPhone

The Simulator has no VoiceOver, so the
[open question](../README.md#open-questions) about it stays. Turn it on in
Settings › Accessibility, and check that:

- a swipe to the right goes through the header, the list and the dock in that
  order, and reads each row as one item with its state;
- in a list longer than the screen, such as Settings, the row behind the dock
  scrolls into view with its name, and is never read as only "button";
- while a panel is open, only the panel is read, and focus goes into it as it
  opens and back to what opened it as it closes;
- the two-finger scrub goes back, one layer at a time, and the question about
  unsaved changes is read by itself;
- a switch, a chip, a tab and a vote say whether they are on or picked;
- a snackbar and a status line that changes are read without being touched, and
  Undo can be reached in its 6 seconds;
- the month and the week can be walked day by day, and each day says its date
  and how many events it has;
- the time wheels change with a swipe up or down;
- typing in the dock's field and sending works, and the keyboard's way out is
  found.

## Known limits

- **iOS lets no app refuse a screenshot or a recording.** A secret is hidden in
  the app switcher only.
- **The phone's largest text** makes the app's text about 1.8 times as large,
  under the 200% the screens are drawn and tested for.

## Alternatives rejected

- **iOS's own look**, with a navigation bar, a tab bar and slides from the side:
  a second design to approve and keep, for the same family's screens.
- **SwiftUI's window with `preferredColorScheme`:** it themes the window, but
  leaves no way to turn the status bar white over a black picture.
- **iOS's calendar for days:** the app's month shows the same on both phones and
  keeps the form's panel open.
