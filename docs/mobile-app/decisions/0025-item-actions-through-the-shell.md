# 0025: Item actions go through the shell, as built in the app

The app follows [modules 0018](../../modules/decisions/0018-item-actions-through-the-shell.md):
a module offers an action on other modules' items through its
`ModuleEntry`, and the shell only routes it. Chat fills the slot with "Send
to chat", a bottom sheet.

- **Status:** accepted, 2026-12-19, in [Item-action seam in the mobile shell, and chat's "Send to chat" sheet](/tasks/95f286ab-d51e-44c8-84fe-51abfbaf05a6).

## Context

On the web, `WebSurface.itemAction` holds the slot and `useItemActions`
routes it (modules 0018). The app has the same need: the shopping list,
notes, tasks and calendar show "Send to chat" in an item's ⋯ menu
([chat spec](../../chat/spec.md#send-to-chat)), but a module never imports
another ([0009](0009-di-and-navigation.md),
[architecture 0004](../../architecture/decisions/0004-module-layers.md)),
and the action goes while chat is switched off or out of the member's reach
([0013](0013-navigation.md)).

## Decision

- **One slot.** `ModuleEntry.itemAction` is an `ItemActionSlot`
  (`modules/ItemActionSlot.kt`): a `label`, an `icon`, `needs` (the
  permission the member must hold on the offering module) and a composable
  `Sheet(host)`. The `ItemActionSheetHost` gives the sheet the `ActionItem`
  (its `StoredLink` `{ module, itemId }`, its `title` and an optional
  `suggestedText`), the `ShellNavigator`, a snackbar on the item's screen and
  `onClose`.
- **The shell routes it.** `ItemActionRouter` (`shell/itemactions/`) works
  out, live, the actions an item is offered with the pure
  `offeredItemActions`: none on a private item or while the modules load,
  never the item's own module's, and each only while its module is
  `ModuleAccess.Open` with a permission that covers `needs`. It names no
  module. An item's screen calls `rememberItemActions(item, private,
  navigator, snackbar)` and gets the `menuItems` for its ⋯ menu, disabled
  with "Needs a connection" while offline, and `OpenSheet()`, which it
  draws.
- **Module access lives in `EnabledModules`.** Its one cached `GET
  /api/v1/modules` query now holds a `ModuleAccess` per module (`Open` with
  the permission, `SwitchedOff`, `NotAvailable`), as the web's
  `moduleAccess` does. `access` and `accessOf(key)` read it; `keys`,
  `permissionOf` and `entries` read the same map, so a `module-switched` or
  `permissions-changed` event changes the menus and an open sheet at once.
- **The sheet is a panel in a dock of its own**, `PanelOverScreen`, in a
  window over whatever the item's screen is: one with a dock, one not yet
  moved to the new design, or a bottom sheet. So every module opens the same
  panel, and none has to put it in its own dock. It shows the item as a row,
  an optional message, and the conversations the member may post in, the one
  used last first and picked, with the rows of Send to
  (`chat/ui/share/ChatPickRow.kt`).
- **Its state is a plain holder, not a ViewModel.** `SendToChatModel` lives
  as long as the sheet, in its composition's scope: the sheet isn't a
  destination, so there is no back stack entry to own a ViewModel. It posts
  `{ text, link }` through `ChatRepository.postMessage`, maps the refusals
  (422 `link-not-available`, conversation closed, chat switched off,
  permission too low, anything else as the common message) and blocks Send
  when chat is switched off or the member's permission drops below edit
  while it is open.
- **Snackbars go through the host.** Once sent, the sheet hides and the
  item's screen shows "Sent to *conversation*" with "Open chat", which opens
  chat's tab and pushes the conversation; the member stays on the item.
- **Added 2026-12-25:** `ItemActionSlot` says with `takesPrivateItems` whether its
  action takes private items, and `offeredItemActions` offers such an action on a private item too.
  "Send to chat" stays hidden there. This follows
  [modules 0018](../../modules/decisions/0018-item-actions-through-the-shell.md#decision),
  for Location's "Remind me at a place", as answered by the CTO in
  [Reminders tied to a place or a person, designed first](/tasks/86cac1df-2e56-4d9f-bcf3-1d1a59458f17).
  A private note passes `linkable = false` and is offered none.

## Reasons

- The item modules depend only on the shell's `rememberItemActions`, never
  on chat, as on the web.
- A module that is off or out of reach leaves no trace in the menus, with no
  check of its name in the shell.
- One module access map serves the bar, the screens' permission checks and
  the item actions, from one request.
- The snackbar outlives the sheet, so it belongs to the item's screen.

## Consequences

- Closing the sheet while a send is in flight cancels it on the phone; the
  server may still have posted the message.
- The open sheet is kept in `remember`, so it closes on a configuration
  change such as rotation.
- Each item module adds `menuItems` to its ⋯ menu and draws `OpenSheet()`
  on its item's screen. An anchored dropdown menu, such as the task sheet's
  and the event sheet's ⋯, draws them with `ItemActionMenuItems`.
- Each module maps its item to the `ActionItem` in one
  `remember<Item>ItemActions` helper (`rememberListItemActions`,
  `rememberTaskItemActions`, `rememberEventItemActions`; notes in its
  actions sheet), which its screen and its tests share. A repeating event
  passes the opened occurrence's When as the suggested text.
- On Tasks and Calendar the item is itself a bottom sheet: the action's
  sheet stacks over it, and its snackbar shows on the item sheet, through
  `BottomSheet`'s `snackbar`, since the screen's own would be under it.
- Notes and Shopping list keep one sheet at a time: the item's actions sheet
  or menu closes before the action's sheet opens, and the snackbar shows on
  the screen. The Notes `Content` composables take the navigator and the
  router for this.

## Alternatives rejected

- **A ViewModel for the sheet:** it would need a back stack entry or a
  ViewModel store of its own for a sheet over another module's screen.
- **A screen pushed for Send to chat:** the member stays on the item.
- **The panel in the item's screen's own dock:** Notes, Tasks and Calendar
  have no dock yet, a task and an event are themselves bottom sheets, and each
  module would have to host it.
- **Item modules reading chat's access themselves:** they would name chat.
