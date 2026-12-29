# 0042: Each member picks the modules in their bar

A member picks the three modules between Today and More, and their order, in
an edit mode of More. The server keeps the picks. A picked module that is away
gives its place to the next one and gets it back when it returns.

- **Status:** agreed, 2026-12-28, in [Design the bar's edit mode in More and write down its rules](/tasks/d92158fb-f972-44e9-964b-8a0fb42e82d3), with its [design](../design/edit-bar.html).
- **Supersedes:**
  - in [0013](0013-navigation.md), the fixed Shopping, Calendar and Chat
    between Today and More, and the bar without them when they are off;
  - in [0027](0027-one-dock-on-every-screen.md), "The tabs stay the five of
    0013".

## Context

The bar was the same for everyone, so someone who lives in Tasks or Notes
opened More many times a day. 0027 left picking tabs for later.

What the user agreed first: a bar for each member, kept on the server, in the
mobile app only; Today and More fixed; tiles dragged between More and the bar,
with taps that do the same; "Done" saves; and Shopping, Calendar and Chat for a
member who never edits.

## Decision

### What goes where

One function, apart from any screen, lays out the bar from the member's picks
and the modules open to them:

1. A picked module that is open to the member has its place.
2. A place whose module is away, or that has none, goes to the first module in
   the **app's order** that is open and not picked: Shopping, Calendar, Chat,
   Tasks, Notes, Documents, Location, Rewards. A new module names its own place
   in that order.
3. With no module left, the place isn't drawn.
4. More has a tile for every other module, in the app's order.

"Away" is a module switched off for the family, one the member has no
permission for, or one this version of the app doesn't know.

A member who never chose has the picks Shopping, Calendar and Chat by the same
rule. With Calendar off, their bar is Shopping, Tasks and Chat. Before, it was
Shopping and Chat.

Every module can be in the bar, so every module has a main screen with tabs.
Rewards gets one. From a task, a link or a notification it still opens on top
of the screen.

### What is saved

- **The server keeps** an ordered list of the picked modules, three at most, or
  nothing for a member who never chose. It never changes a list because a
  module is away.
- **Done saves**, for a member who never chose, the bar as they left it.
- **For a member with picks,** a place that shows the same module as when
  editing started keeps its pick, also one that is away. A place that shows
  another module saves that one, and the pick that was away is given up.
- **Done never changes the bar on the screen.** When two modules are away,
  keeping a pick can bring another stand-in to its place. That place is then
  saved as it shows.
- **Done with nothing changed** saves nothing and closes.
- **"Use the default bar"** clears the picks once Done is tapped, so the member
  counts as never having chosen, and follows a new default.

With Notes, Location and Chat picked and Location switched off, the bar shows
Notes, Shopping and Chat:

| The member | Saved | The bar once Location is back |
| --- | --- | --- |
| Puts Tasks in the first place | Tasks, Location, Chat | Tasks, Location, Chat |
| Puts Documents in the middle place | Notes, Documents, Chat | Notes, Documents, Chat |
| Swaps the first two places | Shopping, Notes, Chat | Shopping, Notes, Chat |

On the server:

- **The table** `member_bars` has a row for each member who chose, with the
  module keys in order. No row means the member never chose. Removing a member
  deletes theirs.
- **`GET /api/v1/account/bar`** answers the caller's own bar, `{ modules }`:
  the picked keys, or null for a member who never chose.
- **`PUT /api/v1/account/bar`** saves `{ modules }`, and null clears the picks.
  It takes a module that is away. An unknown key, or that of a module only
  admins have, is `module-not-found`. No module, more than three or the same
  one twice is `validation-failed`.
- **`bar-changed`**, a live event, tells the member's own devices of a change
  ([live-updates](../../live-updates/spec.md#who-gets-an-event)).

### Editing

- **It starts** from "Edit bar" in More, or by holding a tile in More or one of
  the three tabs under it, which lifts it at once. More turns into the editor:
  the rows go, and the tiles and the bar stay about where they were.
- **Every move is a swap**, so the bar is never short: a place with another
  place, or a place with a tile in More. The tile that leaves the bar takes the
  other's place in More until Done. Two tiles in More don't swap.
- **Tapping** a tile picks it, and tapping what it should swap with swaps them.
  Tapping it again, or Back, lets it go.
- **What moves** has an outline and a handle. **What stays** has no fill and a
  lock: Today, More, and Members, which isn't a module. A place kept for a
  picked module that is away is dashed, and a note names the module.
- **Leaving:** Back, the cross and a tap outside go back to More, and ask
  "Discard your changes?" first if there are any. Swiping down does nothing.
- **Few modules:** with two or three, all are in the bar and only their order
  changes. With fewer, there is no "Edit bar".
- **Saving** waits for the server, then closes More and says "Your bar is
  saved". If it fails, the editor stays with its changes and says so.
- **Offline,** "Edit bar" is greyed with "Needs a connection". If the
  connection goes while editing, the changes stay and Done is greyed.
- **When modules or picks change meanwhile,** a module that went away leaves the
  editor and its place is filled by the rule. What the member changed stays. A
  bar saved on another device doesn't replace an open edit, and the last Done
  wins.
- **The phone keeps the last bar it had**, the picks and which modules were
  open, so the app opens with it, also offline. Signing out clears it. After
  signing in, the places show once the picks are known: never the default first
  and the member's own a moment later.

How it looks, what a screen reader says and every text in both languages are in
the [design](../design/edit-bar.html). The rules for screens are in the
[UI guidelines](../ui-guidelines.md#3-the-same-action-is-always-in-the-same-place).

## Reasons

- One rule for picks and for the default means one place to test, and a new
  module needs nothing in the bar's code.
- Filling a place where it is keeps the other two where the thumb knows them.
- A place the member didn't touch says nothing about the module that is away,
  so losing that pick would be a surprise.
- A member who never chose didn't pick what is away either, so what they see is
  what they pick.
- Two taps cover every move, bar to More included, and a screen reader finds
  them in the tiles themselves.

## Rejected

- **Leaving a place empty**, or taking a module out without another: the next
  module would fill the place at once, which looks like a mistake.
- **Pushing the others along** instead of swapping: one drop would move three
  modules.
- **A panel of moves for each tile:** it covers the bar it is about, and takes
  as many taps.
- **Saving the stand-in with any edit:** changing the order would quietly give
  up a module that is only switched off for a while.
- **Saving each swap at once, with no Done:** other devices would follow every
  step, and a slip would be saved.
- **Editing offline:** only the shopping list is edited offline
  ([0017](0017-loading-empty-error-offline.md)), and the bar changes too seldom
  to need it.
- **Tiles that wobble while editing:** the app keeps still
  ([0034](0034-calm-motion-and-loading.md)). The outline and the handle say the
  same with reduced motion on.

## For the build

- The editor's panel has a row of its own and stands on the tabs, which
  `DockPanel` can't do together yet.
- `DockPanel` needs a way to ignore swiping down without being `locked`, which
  also turns off Back and a tap outside.
- The lifted tile is drawn over the whole dock, as the panel cuts off what
  leaves it.
