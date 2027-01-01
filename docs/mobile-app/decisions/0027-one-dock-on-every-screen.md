# 0027: One dock at the bottom of every screen

Every screen has a header to read, a list, and one dock at the bottom that
holds all its actions. Options, details, forms and questions open from it. On
a map, the panel starts folded so the map keeps most of the screen.

- **Status:** agreed, 2026-12-22, in [UI redesign](/tasks/5c171411-eed5-4dae-9059-6fa940c3550c), with the [design](../design/new-design.html) approved at its Review Design gate. The wide button and the chat's right place are no longer always orange, by [0044](0044-orange-only-for-main-actions.md).
- **Amended** by [0029](0029-panels-and-the-map-hold-still.md), 2026-12-23: the map stays still under its panel, and the dots stay while writing in a chat. By [0042](0042-each-member-picks-their-bar.md), each member picks the three tabs between Today and More.
- **Supersedes**, on every screen, as all are now rebuilt:
  - in [0013](0013-navigation.md), the top bar's actions, bell, avatar and
    overflow, and the floating action button. The tabs, More, back and the
    back stacks stand;
  - in [0015](0015-sheets-and-dialogs.md), the centred dialog, Save in a
    sheet's header, the close button in its title row and the top bar's
    menu. Sheets and Undo stand;
  - in [0017](0017-loading-empty-error-offline.md), the banners under the top
    bar, the empty state's button and the floating action button. The states
    stand.

## Context

The app's screens grew module by module. Adding was a floating button on most
screens, a button at the end of the list for places and a plus in the top bar
for rewards. Options hid behind dots at the top, in the middle of a sheet or
behind a long press. The user asked for a cleaner, more spacious design, the
same on every screen, with common actions in reach of a thumb and room for a
lot of data.

## Decision

- **Header, list, dock** on every screen. The dock's left place opens options
  or closes, the middle is a field or the main button, the right adds or
  sends.
- **The bell and the avatar** move into More. Today shows new notifications.
- **The dock with tabs is 124 dp high.** The tabs stay the five of 0013.
  Choosing your own tabs may come later.
- **A map's panel** opens folded to one line, never covers more than half the
  screen with the dock when open, and hides on a tap on the map.
- **The rules** live in [ui-guidelines.md](../ui-guidelines.md), and every UI
  change follows them.

## Reasons

- One place for actions means learning one screen teaches them all.
- The bottom of the screen is where the thumb is. The top is only read.
- Typing to find and add in one field stays quick however long a list gets.
- A map covered by a list for more than half its height is hard to use. The
  first draft of this design did that, and the user sent it back.

## Alternatives rejected

- **The floating button and top bar menus of 0013:** out of a thumb's reach,
  and different on each screen.
- **The bell and the avatar on every main screen:** one tap quicker, but they
  fill the top of every screen. The user agreed to give that up.
- **A lower dock without the field on main screens:** saves 60 dp, but adding
  takes two taps.
- **The people on the map always listed:** left about 40% of the screen for
  the map.
