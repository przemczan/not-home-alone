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
  it as well now; they followed the phone's before.
- **Swiping back** drives the same back handlers as Android's gesture, so each
  layer and the question about unsaved changes are the shared code's. Back by
  gesture shows our own 200 ms fade ([0034](0034-calm-motion-and-loading.md)) on
  both phones. The library's own would slide the screens.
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
server, on GitHub's `macos-26` image with Xcode 26.4.1. In
[the first run](https://github.com/przemczan/not-home-alone/actions/runs/52109717514),
on 2026-12-27, these passed:

- a swipe from the left edge closes a panel, then the screen under it;
- the event form's dock stays above the keyboard;
- the dark theme reaches the status bar;
- at the phone's largest text, Today and its dock still fit.

The time wheels opened and set the time, but the test then tapped the wrong row,
so the question about unsaved changes is not proven yet. Nor is the cover in the
app switcher, as the test looked for a wrong label before it got there. Both
mistakes in the test are corrected and wait for the next run.

**Apple's accessibility audit** ran on Today, Shopping, Calendar, Chat and
Settings. It reported nothing about contrast, clipped text or text size. What it did
find:

- the status line under a title is "too small to tap" on four screens. Nothing
  there is tapped: it is read aloud when it changes;
- one element on Today is too small, and the audit doesn't say which;
- two elements in Settings, at the dock's height, have no description. What they
  are is still open.

More was audited before it had opened, so its result doesn't count.

## To try with VoiceOver on a real iPhone

The Simulator has no VoiceOver, so the
[open question](../README.md#open-questions) about it stays. Turn it on in
Settings › Accessibility, and check that:

- a swipe to the right goes through the header, the list and the dock in that
  order, and reads each row as one item with its state;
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
