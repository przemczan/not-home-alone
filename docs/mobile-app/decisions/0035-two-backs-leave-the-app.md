# 0035: Two Backs leave the app

Back on Today says "Press Back again to exit". A second Back while that shows
leaves the app.

- **Status:** agreed, 2026-12-27, asked for in [Improvements](/tasks/7318ee0c-fd8b-4075-b7f7-812d7799f8e7).
- **Supersedes:** in [0013](0013-navigation.md), that one Back on Today leaves
  the app.

## Context

Back closes one layer at a time and ends on Today. One press too many there
closed the app.

## Decision

- The first Back on Today, with nothing open over it, shows a snackbar for its
  usual 4 s. While it shows, no screen takes Back, so the next one is the
  system's, with its own animation.
- Once the snackbar is gone, it takes two Backs again.
- Back elsewhere stays as it was: it closes the topmost layer, and another
  tab's main screen goes to Today.
- Sign-in and the version prompts still leave with one Back.

## Rejected

- **Closing the app from code on the second Back:** the system does it
  already, and keeps the app in memory on the Android versions that do so.
