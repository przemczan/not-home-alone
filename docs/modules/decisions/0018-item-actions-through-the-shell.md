# 0018: Item actions go through the shell

A module may offer an action on other modules' items, such as chat's "Send to
chat". It offers it through its web surface, and the shell only routes it.

- **Status:** agreed, 2026-12-16, with the CTO, in [Send to chat from Shopping list, Notes, Tasks and Calendar](/tasks/eb83ab5c-1047-41d3-a50a-78122d8e491a).

## Context

[0008](0008-links-between-modules.md) and [0017](0017-links-as-built.md) let
chat store a link to an item of the shopping list, notes, tasks or calendar.
Members post one from the item itself, with "Send to chat" in its ⋯ menu. The
item's module must show the action, but a module imports no other module
([architecture 0004](../../architecture/decisions/0004-module-layers.md):
`web-layers`), and the action must go while chat is switched off
([0016](0016-required-modules.md) lets a module need another; chat needs none).

## Decision

- **One slot.** `WebSurface.itemAction`
  (`apps/web/src/shell/surfaces.ts`) is an `ItemActionSlot`: a `labelKey`, an
  `icon`, `needs` (the permission the member must hold on the offering
  module) and a `Dialog`. The dialog gets `ItemActionDialogProps`: the `link`
  (`{ module, itemId }`), a `title`, an optional `suggestedText` and
  `onClose`.
- **The shell routes it.** `useItemActions`
  (`apps/web/src/shell/item-actions/use-item-actions.tsx`), with
  `ItemActionsProvider` in the root layout, gives an item module the actions
  it may show. It never names the offering module. It hides an action while
  the offering module isn't open to the member with `needs`, on private items
  and on the offering module's own items.
- **Item modules import only the shell's hook,** never the offering module,
  its dialog or its API client.
- **The offering module does the work:** chat's dialog lists the
  conversations, posts the message and handles the refusals, as in the
  [chat spec](../../chat/spec.md#send-to-chat).

- **Added 2026-12-25:** the slot says with `takesPrivateItems` whether its action
  takes private items. The
  shell goes on hiding an action on private items unless it does. "Send to chat"
  doesn't, as it would share them; Location's "Remind me at a place" does, as
  only the member who sets the reminder sees it
  ([location 0011](../../location/decisions/0011-reminders-at-a-place.md)).
  Private notes stay out, as their links never resolve, even for the owner
  ([0017](0017-links-as-built.md)): their menu passes `linkable: false`. Answered by the CTO in
  [Reminders tied to a place or a person, designed first](/tasks/86cac1df-2e56-4d9f-bcf3-1d1a59458f17).
  Built on the web and in the Android app.

## Reasons

- A module that is off or out of reach for a member leaves no trace in the
  other modules' menus, with no check of its name in the shell.
- Another module that wants to offer an action later fills the same slot.
- Modules stay apart, as in 0008: the layers check can keep forbidding
  imports between them.

## Alternatives rejected

- **The shell calling chat's API itself:** the shell would name chat and know
  its rules for who may post and where.
- **Item modules importing chat's dialog:** four modules would depend on
  chat, and could not be built or left out without it.
