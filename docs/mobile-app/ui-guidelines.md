# UI guidelines

The rules every new or changed screen of the mobile app follows, so that a
person who knows one screen knows them all. [design/new-design.html](design/new-design.html)
draws them on a working phone,
[design/edit-bar.html](design/edit-bar.html) draws editing the bar,
[design/app-lock.html](design/app-lock.html) draws the app lock, and
[0027](decisions/0027-one-dock-on-every-screen.md),
[0028](decisions/0028-the-dock-in-editors-steps-and-settings.md),
[0029](decisions/0029-panels-and-the-map-hold-still.md),
[0030](decisions/0030-votes-and-controls-inside-a-row.md),
[0032](decisions/0032-outside-calendars-are-outlined.md),
[0037](decisions/0037-the-look-and-habits-of-ios.md),
[0042](decisions/0042-each-member-picks-their-bar.md),
[0043](decisions/0043-app-lock.md) and
[0044](decisions/0044-orange-only-for-main-actions.md) say why.

- **Must** and **never** are rules. To break one, change it here and in a new
  ADR first, then on every screen it touches.
- For the web app, the [design system spec](../design-system/spec.md) applies.

## 1. Every screen has the same three parts

| Part       | What it holds                                                                                                      | Never                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| **Header** | The title, one status line, and Back on a pushed screen. Active filters sit under it as chips with a cross         | An action, a menu, the bell or the avatar     |
| **List**   | The content, as rows under small section titles. A chat, a date grid or a map can take its place                    | An add button, a border, a divider, a card    |
| **Dock**   | Every action, at the bottom. It opens upwards for options, details, forms and questions                              | A second toolbar or a floating button beside it |

- The status line is the only place for state: how much is left, who is
  typing, sharing, offline since when, couldn't load.
- What a person writes in the screen itself, such as a note, has its title as a
  field in the header's title place while they write.
- Only the next event on Today is a card.

## 2. The dock has three places

| Situation                     | Left          | Middle                              | Right                                      |
| ----------------------------- | ------------- | ----------------------------------- | ------------------------------------------ |
| A list you can add to         | Dots: options | Field: "Add an item"                | Orange plus: the full form                 |
| A list you can only look at   | Dots          | Field: "Find a reward"              | Grey: the second most used action, or none |
| A checklist in a note         | Dots          | Field: "Add an item"                | Grey pencil: edit the note                 |
| Typing in the field           | Cross         | What you typed                      | Orange arrow: add or send it               |
| A chat with nothing written   | Dots          | Field: "Message General"            | Grey paperclip: attach                     |
| Writing in a chat             | Dots          | What you write                      | Orange arrow: send it                      |
| Writing a longer text         | Dots          | Format tools, which scroll sideways | Orange check: done writing                 |
| Nothing to type               | Dots          | Orange wide button: main action     | Grey: the second most used action, or none |
| Nothing to type or finish     | Dots          | Grey wide button: "Edit the event"  | Grey: the second most used action, or none |
| A form or a choice is open    | Cross         | Orange wide button: Save, Send      | None                                       |
| A step, such as a permission  | None          | Orange wide button: Continue        | None                                       |
| Settings, saved as you change | Dots, or none | Field: "Find a setting"             | None                                       |
| A question before deleting    | Cross         | Red wide button naming the act      | None                                       |
| Picking rows to delete        | Cross         | Red wide button: "Delete 3 items"   | None                                       |
| Editing the bar               | Cross         | Orange wide button: Done            | None                                       |
| The app is locked             | None          | Orange wide button: Unlock          | None                                       |

- **The wide button is orange only for a main action:** one that saves, sends,
  adds, finishes, approves, answers a question or takes a step on, such as
  "Mark as done", "Check in" or "Got it". It is grey where it only
  - opens something to read or change: Edit, Comments, a chat, a page or
    another screen;
  - leads back, such as "Back to Members";
  - tidies or takes back, such as "Mark all as read", "Pin" or "Not done yet".

  A screen with only such acts has no orange button. The one button that ends a
  panel, such as "Got it", "Done" or "Back to your tasks", is that panel's step
  on, so it stays orange.
- **A place with nothing in it is left out**, and the middle takes its room.
- **Under an open panel only the cross stays**, or the panel's own wide button
  beside it. The field and the right place come back once the panel is closed.
  Two things keep the field: what it found, and a chat's own field, whose text
  waits under the options.
- **In a chat the dots stay while you write**, so attaching a photo is one tap
  away. Back hides the keyboard. The cross is there only to stop an edit or a
  reply.
- **A field with text in it shows what it found** each time it is tapped.
- **Where the arrow could do one of several things**, as on Today, the row of the
  one it will do is in `fill` with the arrow at its end.
- **The hint in the field** is always one line. At large text it gets smaller to
  fit, never below its normal size, so the dock stays as high. One still too
  long ends in an ellipsis.
- **While picking rows to delete**, "Select all" is the grey wide button above
  the red one, and "Clear the selection" once all are picked. The status line
  says how many are picked, and the cross or Back ends picking.
- **A second choice that needs words**, such as "Not now" or "Send back", is a
  grey wide button above the orange one. Two at most. On the lock screen it is
  "Sign out".
- **The format tools take the field's place** while someone writes a note.
  They never sit in a second bar above the keyboard. The text saves itself, so
  the status line says "Saved" and the check only closes the keyboard.
- **A panel whose wide button only closes it**, such as "Well done" after a
  Child's task, has no cross beside it.
- **A list with nothing to add and no main action**, such as the category order,
  keeps the field to find in it.
- **Tabs** show under the dock's row on main screens only: Today, and the first
  screen of every module, Members and Settings. Pushed screens don't have them.
- **The bar** is Today, three modules the member picks, and More
  ([0042](decisions/0042-each-member-picks-their-bar.md)). Any module can be in
  it, so each has a main screen, a label that fits a tab in Polish, an icon and
  a place in the app's order. A new module goes last in that order, so it starts
  in More and moves nobody's bar.
- **While the bar is edited**, it stays under the panel's own row, as the
  places to drag to. Nowhere else does an open panel have both.
- **One next step** may float just above the dock, such as "Jump to a
  category" or "128 new". It stands at the end, over the plus, so it covers no
  title's start. A snackbar takes the same place, so only one shows at a time.
- The end of every list must scroll clear of the dock and the next step.

## 3. The same action is always in the same place

| To                         | Always                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| Add                        | Type in the dock, or tap the plus for the full form                                      |
| Find                       | Type in the same field. Matches show first, "Add …" last. In a chat, Search is an option |
| Open                       | Tap the row                                                                              |
| Do the row's main action   | Tap its circle, or swipe right: tick off, mark done, approve, reply                      |
| See other options          | The dots. Holding a row is a shortcut to the same options                                |
| Change                     | The wide button: a grey Edit where you read first, an orange Save where it opens ready   |
| Finish something to do     | The wide button: "Mark as done", or "Approve". Edit is then the first option             |
| Put in order               | Drag the handle at the row's end, or tap the row for Move up and Move down               |
| Swap tiles                 | Drag one onto the other, or tap one and then the other                                   |
| Delete                     | Last in the options, in red                                                              |
| Close                      | Back, swipe down, tap outside, or the cross                                              |

- **A list whose items start from a secret**, such as a link, adds with the wide
  button, which opens the form. A secret must never wait in the dock's field.
- **To act on several rows at once**, "Select items" in the list's options
  starts picking ([0036](decisions/0036-picking-rows-to-delete.md)). Until it
  ends, a tap anywhere on a row picks it. The rows have no circle, swipe or
  options, and no section is folded, so nothing is picked out of sight. A row
  that can't be picked is quiet and says why.
- **Tiles are dragged in an edit mode only**, which a visible action starts.
  Holding a tile is a shortcut to it. For now that is "Edit bar" in More.
  - In the mode a tile opens nothing, counts and dots are away, and what isn't
    part of it leaves the panel.
  - Every drop is a swap. What it would swap with shows it before the finger
    lets go. Dropped anywhere else, the tile goes back.
  - A tile lifts as soon as the finger moves. Where the tiles scroll, it lifts
    after a hold. The lifted tile shows above the finger.
  - The panel has no handle, and swiping down doesn't close it. Back lets go of
    a picked tile first.
  - Nothing is saved before Done.
- Every swipe, hold and drag must have a tap that does the same.
- A control inside a row, such as a poll's option, has its own tap. Holding it
  still opens the row's options.
- An item that holds its own list opens as a pushed screen: a list, a chat, a
  person. Any other opens from the dock: an item, an event, a message.

## 4. Options, details and forms open from the dock

- **Order of options:** the most used as tiles, up to four in a row or six in
  two rows of three. Then filters as chips, then rows with an icon, then
  Delete. A row that opens a choice shows the current value at its end.
- **Options about different things** are grouped under small titles, such as
  Sharing, Places and reminders, and Map. What is about all of them, such as
  the location switch, comes before the first title.
- **What to show first:** if a screen has more than about four options, show
  what most people use every day and put the rest in the options.
- **Forms** start with the fields most entries need, five at most. The others
  wait as chips under "Add more". The main action stays in the dock, and a
  form with unsaved changes asks before it closes.
- **Controls:** chips to pick from a set, a segmented control for two or
  three choices, a switch for on and off. A long set, such as members, chats or
  time zones, is a list of rows with a check at the end of the picked ones, as
  are rows picked to delete. The circle at a row's start only ever means done.
- **A vote** is a set of tiles in `fill`, each with its text, a bar and who
  chose it. Yours has a `primary` outline, bar and a check at the end. Once the
  poll is closed, the `primary` bar is the winner's. Without `fill`, a tile can
  only be read.
- **Pickers**, such as a date, a repeat or a place, open in the same panel over
  the form. Their wide button names what it sets, and Back returns to the form.
- **Settings** show their value at the row's end. A switch or a pick saves at
  once. What is typed has a Save button.
- **Shown only once**, such as a link or recovery codes: the panel stays until
  the wide button closes it. Swiping down and tapping outside do nothing.
- **An option that opens something** closes its panel first, and opens the
  screen or the next panel once that one is gone. Two never move at once.
- **Questions:** what can be undone is done at once, with Undo for 6 s. What
  can't be undone, or takes many things others added off a list, asks in the
  dock first: the act in the title, the consequence in one sentence, the act on
  the red button. There are no centred dialogs, except the system's own.

## 5. Maps, pictures and other full-screen content

- The map fills the screen behind the header and the dock. It is what people
  came for, so everything else gives way to it.
- The page's colour stays solid behind the whole header, the status line
  included, in one line or two. It fades out only below it, as what the line
  says, such as who sees you, must always be readable.
- The panel above the dock's row has three views:
  1. **Folded**, how it opens: one line, at most 60 dp plus the handle. The
     dates of a history may take two lines. At least 70% of the screen is map.
     On a phone under 680 dp high it is a little less, about 68% at 640 dp, as
     the touch areas keep their size.
  2. **Open**: the list or the details. The dock and the panel together never
     cover more than half the screen, and a longer list scrolls inside.
  3. **Only the map**: a tap on the map hides the panel and the tabs. The
     dock's row stays.
- Pulling the handle, tapping the arrow and Back all move between them. "Show
  only the map" is also in the options.
- **The map stays still when the panel changes.** It moves only to show what
  someone asked for: everyone as it opens, a person, a place, a day, or where
  they are. That lands in the part still free.
- **A map that can't be drawn says so** and offers "Try again". It is never left
  grey. With the phone's location off, the map stays as it was, the status line
  says so, and the next step turns it on.
- **A form about the map**, such as a place's, rests above the dock without a
  scrim or a handle, so the map shows what changes. It stays open while you
  type, and asks before unsaved changes go.
- **A picture** fills the screen on black, in light and dark. The header says
  who sent it and when, and the dock keeps its places. A tap hides both, and
  swiping sideways shows the next one.

## 6. Lots of data

Draw and test every list with little data and with a lot, before review.

| When                        | Do                                                                           |
| --------------------------- | ---------------------------------------------------------------------------- |
| A list has over 20 rows     | Section titles with counts, what matters now first, load more while scrolling |
| A section is long           | Fold it after five rows with "9 more in Bought", but see below               |
| A list needs narrowing      | Chips in the options. The active one shows under the header                  |
| A name is long              | One line with an ellipsis, but see below. The full name shows when it is open |
| More than three people      | Two or three avatars, then "+4"                                              |
| A count passes 99           | "99+"                                                                        |
| Markers share a place       | One marker with their avatars                                                |

- **Some texts take more than one line:** a notification's title and its text
  take two each, as the useful part is often at the end. The next event's title
  on Today takes two, as it is what the card is for. A title in the week's hours
  takes up to three, as a day there is too narrow for most words.
- **Two kinds of rows never fold**, however long their section, as one out of
  sight is easily missed: the items still to buy on a shopping list, and the
  documents that expire soon.

## 7. States

The header and the dock never leave, whatever the state
([0017](decisions/0017-loading-empty-error-offline.md)).

- **Loading:** nothing for the first 300 ms, so a quick load shows no loading
  state. Then one spinner in the middle of what the header and the dock leave
  free, or of the panel, and the status line says what is being fetched, such
  as "Getting the chats". What loads after a spinner fades in, and what is
  already in memory shows at once. Never grey rows in place of the real ones
  ([0034](decisions/0034-calm-motion-and-loading.md)).
- **The dock while loading** never changes its kind because something loads.
  Not known yet isn't the same as not allowed. The dock keeps the row it will
  most likely have, greyed if it can't act yet, and typing already works. Where
  that can't be told, it is a grey row that says what is being fetched, after
  the same 300 ms. Never an orange button that loading then takes away.
- **Empty:** an icon, a title and one sentence that points at the dock.
- **Offline:** said in the status line, with what is waiting to be sent.
  Read-only modules keep a greyed dock that says why.
- **Couldn't load:** what is cached stays, with its age in the status line.
  With nothing cached, "Try again" is the wide button.
- **Not allowed:** what a person may not do isn't shown, rather than greyed. If
  they may not see the screen at all, it says so and whom to ask.
- **Locked:** the lock covers everything the app draws, also what has a window of
  its own, such as a panel, a dialog or a file's preview. What is under it stays
  as it was, but counts as not seen: it marks nothing as read and opens nothing
  by itself ([0043](decisions/0043-app-lock.md)).
- **Working:** the status line names the step. Work with several steps lists
  them, with the running one marked. The dock's field turns grey and says what
  the person can do meanwhile, such as "You can leave this screen".

## 8. Look

Use the tokens in `Tokens.kt`, never a raw colour, size or duration in a
screen. A value that has no token yet gets one in `tokens.json` first, or in
`NhaScreenMotion` for motion the web doesn't have.

| Use                                              | Colour token                         |
| ------------------------------------------------ | ------------------------------------ |
| The page                                         | `page`: `card` in light, `background` in dark |
| Fields, chips, tiles, grey buttons               | `fill`, or `fillDock` on the dock    |
| Text, second line, hint                          | `foreground`, `mutedForeground`, `subtleForeground` |
| Hint in the dock's field                         | `mutedForeground`                    |
| Main action, count of new things, today          | `brand`                              |
| The selected tab's icon                          | `indicator`                          |
| Ticks, selected chips, segments, the next step   | `primary`                            |
| Delete                                           | `destructiveText`, `destructive` for the red button |
| Behind a picture that fills the screen           | `stage`                              |

- **`fill`** is `#f4f4f2` in light and `#1c1c1a` in dark, and `fillDock` is
  `#2b2b28` in dark. `muted` is darker than the page in dark, so it can't
  stand in. `subtleForeground` is under 4.5:1 on `fillDock` in dark, so the
  dock's hint doesn't use it.
- **Orange has one meaning:** the main action, what is new or meant for you,
  such as an unread line or a mention of you, and today. At most one orange
  button per screen, for what section 2 calls a main action. Never for a tick, a
  selection or a pin. Three marks also have the brand's colour: the selected tab's icon, the text cursor, and a running
  spinner or progress bar.
- **The selected tab** is marked by its orange icon alone, with nothing behind
  it. Its label is in `foreground`, the others in `mutedForeground`.
- **Tiles and places in an edit mode** keep their icon and label, and a small
  icon in the top right corner says what they do:

  | The tile         | Looks                                                     | Corner              |
  | ---------------- | --------------------------------------------------------- | ------------------- |
  | Can move         | `fill` with a 1.5 dp `input` outline                      | `grip-vertical`     |
  | Stays            | No fill or outline, in `subtleForeground`                 | `lock`              |
  | Kept for another | A 2 dp dashed `input` outline, and a note that names it   | `grip-vertical`     |
  | Picked           | `primary`, as a selected tile                             | `x`                 |
  | Can be swapped   | A 2 dp `primary` outline, 3 dp under a lifted tile        | `arrow-left-right`  |
  | Can't be swapped | `fill` with no outline, in `subtleForeground`             | None                |

- **Member colours** show filled only on people and what belongs to them. The
  same eight colours, outlined, mark an outside calendar and its events. A
  colour picker shows them filled, whatever the colour is for.
- **Filled belongs to a person, outlined comes from outside.** This is about a
  calendar's mark and its events:
  - An outside event is a hollow bar in a row, an outlined block in the day and
    the week, and a hollow square for a dot in the month. Never a tint or a fill.
  - The calendar's mark is an outlined square with the rss icon. It stands where
    a member's face would: at a row's start, on the next event's card and at a
    panel's title. In a week's block the icon alone stands under the title.
  - The calendar's name comes first in the second line, where a member's name
    would be.
- **A colour someone picked** for a note or a folder shows only in its tile at
  the row's start, never behind the whole row.
- **An emoji someone picked**, as for a reward, takes the icon's place in that
  tile. The app's own rows and texts never carry one
  ([design system 0009](../design-system/decisions/0009-emoji.md)).
- **Spacing:** 20 dp at the sides, 12 dp inside the dock's panel. A row is at
  least 56 dp, or 64 dp with two lines, with a 44 dp lead slot and a 14 dp
  gap, so text starts on the same line on every screen. The 48 dp touch area of
  a tick reaches into the row's padding, so it makes no row higher.
- **Dock:** 8 dp from the sides, corners 32 dp, controls 48 dp with 8 dp
  between them, tabs 54 dp. It is 64 dp high, or 124 dp with tabs.
- **Text:** title 30 sp, 22 sp on a pushed screen and in a panel, row title
  and body 16 sp, everything else 14 or 15 sp. Tab labels are 12 sp in regular
  weight, selected or not, and go down to 11 sp where five of them don't fit.
- **Icons:** Lucide only, with a label unless it is in the dock's left or
  right place or is a format tool. The same icon always means the same thing.
- **Motion:** a panel rises in 280 ms. What it replaces in the dock trades
  places with it on the way, so the dock only grows while a panel opens and
  only shrinks while it closes. Every change of screen is the same 200 ms fade,
  for tabs, pushed screens, Back and signing in. The screen underneath stays
  opaque. Nothing slides in from the side, and nothing moves when the phone
  asks for reduced motion.

## 9. Words

- The day something came or changed, at a row's end, is short, such as
  "2 Nov 2025", so the words keep the room.
- Say what a person can't use now, not which part behind it failed: "Just say it
  isn't working right now". The exact reason is for admins, in Settings.
- Name the act on the button: "Delete the list", never "OK" or "Yes".
- A button that puts something new in the app says "Add" and the thing, with no
  article: "Add event", "Add list". A link, an account, a token, a passkey or
  recovery codes, which the app works out itself, say "Create": "Create link".
  Never "Make the event".
- Say what happened and to what: "Milk deleted from Weekly shop".
- To a Child, say what comes next in warm words, such as "10 more points on the
  way", not what the system waits for.
- Sentence case, no full stop on buttons, titles and status lines, and the
  terms of the [glossary](../product/spec.md#glossary). Every text goes
  through `packages/translations`.

## 10. Reach and access

- Everything used daily is in the bottom half. At the top there is only Back,
  which the back gesture does too.
- Leaving the app takes two Backs on Today: the first says "Press Back again to
  exit" ([0035](decisions/0035-two-backs-leave-the-app.md)).
- Touch areas are at least 48 × 48 dp and text follows the font size setting
  ([0014](decisions/0014-sizes-in-dp-and-sp.md)). A date in a week or month
  grid is 48 dp high and a seventh of the width, or of what the hours leave.
- Every tab shows its label. Only at the largest text sizes, where they don't
  fit even smaller, the active tab alone keeps it. There a tab's
  count stops at "9+", and a value at a row's end moves under the title. The
  faces at a header's end go, so the title has the room, and the title and
  the status line may take two lines. An avatar's initials
  keep their size, and an emoji to react with grows only to fit its button.
  The titles in the week's hours keep theirs too, about 11 sp, as a day there is
  never wider. A tap shows the event in full.
  While the bar is edited no tab is active, so a line under the title names
  its modules.
- Every icon button has a spoken label. Colour is never the only sign.
- **What can be dragged** says its place, such as "Shopping, place 1 of 3 in the
  bar", and has its moves in the screen reader's actions menu. A pick and a
  swap are said at once, and the focus stays with what was picked.

## 11. On an iPhone

The design is the same on both phones. A screen never asks which one it runs
on: what differs is behind a shared part.

- **Edges:** the header keeps clear of the notch and the dock of the home bar.
  The list, a map and a picture run under both.
- **Back:** a swipe from the left edge is the back gesture. It closes one layer
  at a time and asks about unsaved changes, with the keyboard as the first
  layer. So every panel and form handles Back, and nothing else starts at the
  left edge. On Today it does nothing, as no gesture of the app leaves it.
  Text written in the page itself, such as a note's, is saved as it is written,
  so there one swipe puts the keyboard away and leaves the page.
- **Keyboard:** the dock rests on it, and a form's main action stays in sight.
- **Theme:** the status bar, the keyboard and the system's sheets follow the
  app's theme, not the phone's. Over a black picture the status bar is white.
- **The system's own controls** are only for what it does better: the time
  wheels, photos, the camera, the share sheet and a file's preview. A day is
  picked in the app's own month on both phones.
- **Text and motion** follow the phone's text size and Reduce Motion.
- **A screen with a secret** uses `SecureWindow`. On an iPhone it covers the app
  in the app switcher, but can't stop a screenshot.
- **Words** don't name Android or iOS in a text both show: say "the phone".

## 12. Building and changing screens

1. **Reuse first.** Build from the components in `ui/components`. A screen
   never styles its own button, row, chip or panel.
2. **Extend second.** If a part is missing, add it or a variant of it to
   `ui/components` and `ComponentCatalogue.kt`, so every module gets it.
3. **Change everywhere.** A change to a shared part applies to every screen
   in the same Task.
4. **Something new?** Find the closest screen in the design and copy its
   places. If nothing fits, propose a rule here before building it.

## 13. Before review

- [ ] The screen has a header, a list and a dock, and nothing else.
- [ ] Each action is where sections 2 and 3 put it, with the same icon and word.
- [ ] There is at most one orange button, and it is a main action. What only opens, leads back or tidies is grey.
- [ ] While it loads, the dock keeps its kind and nothing flashes.
- [ ] The daily action takes one tap with a thumb.
- [ ] It was drawn with no data, little data and a lot, and in every state of section 7.
- [ ] Member colours are filled for people and outlined for outside calendars.
- [ ] It was checked in light and dark, at 360 dp and at 200% text size.
- [ ] Back closes one layer at a time.
- [ ] What a drag, a swipe or a hold does can also be done with taps and with a screen reader.
- [ ] It keeps to section 11, with no text that names the wrong phone.
- [ ] No raw values, no component of its own, no text outside translations.
