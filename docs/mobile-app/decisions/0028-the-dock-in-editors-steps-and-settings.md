# 0028: The dock in editors, steps and settings

The dock keeps its three places while someone writes a note, goes through a
set-up step or changes a setting. The format tools take the field's place, a
second choice that needs words sits above the main button, and settings are
found by typing.

- **Status:** agreed, 2026-12-22, in [Design the mobile screens the first design left out](/tasks/3e2630cb-b65d-47a4-87d5-7ca950f8ce9d), with the [design](../design/new-design.html) of those screens approved at its Review Design gate. The wide button is no longer always orange, by [0044](0044-orange-only-for-main-actions.md).
- **Extends** [0027](0027-one-dock-on-every-screen.md), which drew Today,
  Shopping, Calendar, Chat and Location.

## Context

The first design had no rule for six situations the other screens bring:

- writing a long text with formatting;
- a step with a way out, such as "Not now", and a choice between two answers;
- screens where every change saves at once, so there is no main button;
- something shown only once, such as an invitation link or recovery codes;
- a picture that fills the screen;
- putting things in order.

## Decision

- **Writing:** dots, the format tools in the middle, and an orange check that
  ends writing. The tools scroll sideways, the most used first.
- **A second choice in words** is a grey wide button above the orange one, two
  at most.
- **Settings:** the field finds a setting, and each row opens or changes in
  place. No settings screen has a Save button for the whole screen.
- **Something to do:** the wide button does it ("Mark as done", "Approve") and
  Edit moves to the first option.
- **Shown only once:** the panel closes only with its button.
- **Pictures** follow the map: they fill the screen, and a tap hides the rest.
- **Order:** a handle to drag, with Move up and Move down behind a tap.

## Reasons

- One row above the keyboard leaves the most room for the text on a small
  phone.
- "Not now" and "Send back" can't be said by an icon, and declining to share a
  location should be as clear as agreeing.
- A task is most often opened to finish it, not to change it.
- A link that is gone after a stray swipe has to be made again.

## Alternatives rejected

- **A format bar above the dock:** two bars and the keyboard leave too little
  room for the text, and nothing else in the app has two bars.
- **The format tools behind one button:** bold and lists would take two taps
  each time.
- **No dock in Settings:** they would be the only screens without one, with no
  quick way to a setting in a long list.
- **One Save for a whole settings screen:** easy to forget, and hard to tell
  apart from the settings that save at once.
