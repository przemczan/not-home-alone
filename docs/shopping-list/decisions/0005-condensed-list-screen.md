# 0005: The list screen shows quick add and the items first

An open list shows one line of quick add and then the items. The rest of
the list's controls sit in two header controls, Shopping mode and the ⋯ list
menu, or in the Bought group at the end. This applies on the web and in the
mobile app.

- **Status:** accepted, 2026-12-17, in [Shopping list improvements](/tasks/40d13ba4-48fc-44b0-823e-68aeb95a1ce0).
  Mockup: [redesign-mockup.html](../redesign-mockup.html). Amended
  2026-12-17: Bought starts open ([below](#amendment-2026-12-17-bought-starts-open)). Amended 2026-12-22:
  the mobile app has its own layout ([below](#amendment-2026-12-22-the-mobile-app-has-its-own-layout)). Amended 2026-12-23:
  the mobile app has no shopping mode and starts with Bought folded ([below](#amendment-2026-12-23-no-shopping-mode-on-the-phone)).

## Context

Members open a list mostly to shop from it. On the web, a header with a
Rename button, a card with two switches (Show bought items and Shopping mode,
with its description) and a two-line quick add section all sit above the
items. On desktop the first item starts about 420px down, and on a phone it
starts below the fold. The mobile app is leaner, but it shows Clear bought
items outside the folded Bought group and has no archived notice.

## Decision

- **Header:** the list's name; one caption line, "N items to buy · Made by
  …", plus "View only" for a member without edit; then two controls.
  - **Shopping mode** is a toggle button (pressed while on). On a phone it
    shows its icon only, like the app's basket. Its description becomes the
    button's tooltip and accessible description.
  - **⋯ list menu** holds Rename the list, Add several items, Pin, Send to
    chat, Share with the family, Category order, History and favourites,
    Archive or Restore, and Delete the list. Each item shows only to a member
    who may use it, as today. Category order and History stay on All lists
    too.
- **Quick add is a compact single-line field, not a button that opens it.**
  The row holds the name field, a sliders button for More details and Add.
  Adding is the edit people make most, in the shop too. A button would cost
  a tap on every item and hide the suggestions. A field also matches the
  phone, which already has one line. Add several moves into ⋯.
- **Bought folds into one group** at the end, with its count. It replaces
  the Show bought items switch, and Clear bought items sits inside it, at its
  foot. Its open or closed state is the device's show-bought choice (web
  `use-show-bought`, same `localStorage` key; app `DevicePreferences`).
  **It starts open** on both (amended 2026-12-17, below). A member who closed
  it, or hid the bought items before the group folded, still sees it closed.
- **Notices take one line each.** They stack in this order: offline,
  dropped changes, archived. Offline and archived can't be dismissed. Dropped
  changes keep their dismiss button. The archived notice carries Restore for
  a member who may restore it. The texts get shorter under the same keys.
- **Desktop width:** the list page uses `PageLayout width="narrow"`, so the
  list reads as one column. Since replaced: every page is wide
  ([design system 0016](../../design-system/decisions/0016-one-page-width.md)).
- **Unchanged:** every action and its permission, the offline rules, the
  web's dialog before clearing and the phone's Undo, the phone's shopping
  mode screen, item rows and item details. No server, contract or API change.

## Consequences

- Rename, Add several and Clear bought items (while Bought is closed) take
  two clicks instead of one. Restore takes one instead of two. Every action
  stays within two clicks or taps.
- A member who closes Bought finds it closed on every list on that device
  until they open it again.
- No new design-system parts. The web uses `PageHeader`, `Menu`, `Alert`
  (`action`, `onClose`), `Card` and `Button`. The app uses its existing
  `TopBar`, `OverflowMenu`, `Alert` and `ListRow`.

## Amendment, 2026-12-17: Bought starts open

Starting closed hid an item the moment it was ticked: it moved into the
closed group, so a member who ticked the wrong item couldn't see it to untick
it, and read it as ticking having failed. Bought now starts open on the web
and on the phone. Closing it is remembered on the device as before (web
`localStorage` `"false"`, app `"closed"`), and a member who opened it while it
started closed keeps it open.

## Amendment, 2026-12-22: the mobile app has its own layout

The mobile app moved to its new design, where every action is in a dock at the
bottom ([mobile-app 0027](../../mobile-app/decisions/0027-one-dock-on-every-screen.md)).
This decision's header controls, quick add row and notices now apply on the web
only. On the phone:

- the dock's field finds and adds, and its dots open what the ⋯ menu held;
- shopping mode starts from "Start shopping" above the dock, or the options;
- offline and archived are said in the status line, and dropped changes in the
  list's first row.

Bought still folds into one group at the end, open by default, on both. What the
phone shows now is in the [spec](../spec.md#on-the-phone).

## Amendment, 2026-12-23: no shopping mode on the phone

Decided by the user in [Found bugs and improvements](/tasks/16447a86-206e-42ed-a387-c155125b2274). On the phone only; the
web keeps its shopping mode and starts with Bought open.

- **Shopping mode is gone.** The normal list does the same job, and keeping
  ticked items in place there made them jump twice when unticked. A ticked item
  goes to Bought at once.
- **Bought starts folded**, and the phone remembers it open. This takes back the
  amendment of 2026-12-17 on the phone. The title's count goes up with each
  tick, which shows that the tick was taken.
- **Clear bought items** is in the list's options and asks first, instead of
  Undo afterwards: it also removes what others added.
