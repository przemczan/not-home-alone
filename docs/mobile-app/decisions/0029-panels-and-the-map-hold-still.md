# 0029: Panels take turns and the map holds still

A panel has the dock to itself, what it opens waits until it has closed, and a
map moves only when someone asks it to. The chat keeps its options while
someone writes, and the phone has no shopping mode.

- **Status:** agreed, 2026-12-23, in [Found bugs and improvements](/tasks/16447a86-206e-42ed-a387-c155125b2274), from the user's first days with the new design.
- **Amends** [0027](0027-one-dock-on-every-screen.md) (typing in a chat, the map under its panel) and the shopping list's [0005](../../shopping-list/decisions/0005-condensed-list-screen.md#amendment-2026-12-23-no-shopping-mode-on-the-phone).

## Context

On a phone, the new design flickered and jumped:

- the search field stayed under an open form, where it did nothing;
- a screen or a panel opened over a menu that was still closing;
- the map moved each time the panel over it folded or unfolded;
- the cross that ended typing in a chat hid the options, though Back already
  hides the keyboard;
- a map that got no tiles stayed grey without a word.

## Decision

- **An open panel hides the screen's field** and the dock's right place. Only
  the cross stays, or the panel's own wide button beside it. The results of the
  field and a chat's options keep the field.
- **Close, then act.** An option that opens something goes through one shared
  helper, `closeThen`, which acts once the panel is gone.
- **A screen opens once.** Opening the screen already on top, with the same
  arguments, does nothing. Another chat over a chat still opens.
- **Settings opened from More starts clean.** The other tabs keep where they
  were.
- **The map stays still under its panel.** The covered part counts only when the
  map moves to show what someone asked for.
- **A map that isn't drawn says so:** when its style fails, when tiles fail and
  none was drawn, or after 20 seconds without either. "Try again" clears the
  saved tiles and builds a new map.
- **The dots stay while writing in a chat.** The cross only stops an edit or a
  reply.

## Reasons

- Two things moving at once read as a flicker, even when each is right.
- A map that moves by itself loses the place someone was looking at.
- A failed tile is not an error the map engine reports, so only a rule of our
  own can tell a slow map from one that never comes.

## Alternatives rejected

- **Navigation's `launchSingleTop`:** it ignores the arguments, so a chat opened
  from another chat would replace it.
- **Moving the map to keep everything in view:** what the first design did. It
  made each fold of the panel a camera move.
- **Closing and opening at the same time, faster:** the menu still shows under
  the new screen for a few frames.
