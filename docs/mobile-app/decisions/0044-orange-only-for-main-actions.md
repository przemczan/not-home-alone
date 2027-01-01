# 0044: Orange only for main actions

The dock's wide button is orange when it does what the screen is for, and grey
when it only opens something, leads back or tidies. A chat shows a grey
paperclip until there is something to send.

- **Status:** agreed, 2027-01-01, in [Mobile polish: orange only for main actions, clearer words, and full notification texts](/tasks/120a54e4-cc40-4e6f-89e3-f30b7528b0cd).
- **Supersedes:** in [0027](0027-one-dock-on-every-screen.md) and
  [0028](0028-the-dock-in-editors-steps-and-settings.md), the wide button that
  is always orange, and the chat's orange plus.

## Context

A design critique on 2026-12-30 found "Edit the event", "Edit Ola" and "Mark all
as read" as loud as Save. Orange then no longer says what matters. In a chat the
orange plus looked like sending, but only attached files.

## Decision

- **Orange** is an act that saves, sends, adds, finishes, approves, answers a
  question or takes a step on.
- **Grey** is an act that only opens something to read or change, leads back,
  tidies or takes back. The button keeps its place, size and icon.
- **A document close to its date** has an orange Renew. Otherwise its wide
  button is a grey Edit.
- **A chat** has the grey paperclip at the right while nothing is written, and
  the orange arrow in the same place once there is text.

The rules are in the [UI guidelines](../ui-guidelines.md#2-the-dock-has-three-places).

## Rejected

- **Moving Edit to the right place** and leaving the middle empty: the most used
  act would be the smallest, and an icon alone says less than a word.
- **An outlined button** as a third kind: grey already means "not the main
  action" everywhere else in the dock.
- **Grey for "Got it" and "Done"** in a panel that only closes: it is that
  panel's one step on, and "Not done yet" above it is already grey.
