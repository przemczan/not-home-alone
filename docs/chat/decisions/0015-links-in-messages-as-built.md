# 0015: Links in messages as built

How a link to another module's item in a chat message was built: the columns,
the check when sent, resolving for each reader, how the web stays current, and
what notifications carry.

- **Status:** agreed, 2026-12-16, with the CTO, in [Chat: links in messages](/tasks/61e1b5f2-2373-4cce-89cb-8131d128f0d7).

## Context

[modules 0008](../../modules/decisions/0008-links-between-modules.md) decided
that a link holds the target module's key and the item's id and shows in three
states, and [modules 0017](../../modules/decisions/0017-links-as-built.md)
built the platform's side: `StoredLink`, `ResolvedLink` and
`ModulePlatform.links`. [0013](0013-files-as-built.md) built files in messages.
The [spec](../spec.md#links) gives the rules.

## Decision

**Data model**, migration `0050_chat_message_links.sql`, two nullable columns on
`chat_messages` (`adapters/sqlite/schema.ts`): `link_module` and `link_item_id`.

- A message has at most one link, which never changes, like `reply_to_id`.
  That is why these are columns and not a table.
- Both are set or both are null. The rule is kept in code
  (`message-content.ts`), not in a SQL `CHECK`: a table-level `CHECK` makes
  drizzle-kit rebuild `chat_messages`, which has a foreign key to itself.
- The content rule is text, files or a link: at least one.
- Deleting a message clears both columns.

**Checked when sent.** `PostMessage` resolves the link for the sender through
chat's port `ports/linked-items.ts`. Anything but `available` answers 422
`validation-failed` with the reason `link-not-available`, and nothing is
posted. The reason is the same for an unknown module, a module with no link
target (chat included), a switched-off module, permission none, and an item
that is gone or private to someone else, so the sender learns nothing they
couldn't already see.

**Never edited.** An edit changes the text only, as with files and the message
replied to. It may clear the text on a message that has files or a link.

**Resolved for each reader.** The API never returns the stored
`{ module, itemId }`. It returns the caller's `ResolvedLink` on the message,
on the quote of the message replied to, on a conversation's `lastMessage` and
on pins, which reuse the message body. A deleted message answers `link: null`.

- Chat's port `ports/linked-items.ts` only answers whether a link is
  available, since only adapters use the contracts' types. The adapter
  `adapters/links/platform-linked-items.ts` implements it over
  `ModulePlatform.links`, and also gives the HTTP handlers the full
  `ResolvedLink`. Chat imports no other module
  ([modules 0008](../../modules/decisions/0008-links-between-modules.md),
  [architecture 0004](../../architecture/decisions/0004-module-layers.md):
  `module-boundaries`).
- Each answer resolves each item once, with a cache per request.
- While a module is off, the link stays stored and shows as switched off.
  Switched back on, it works again.
- `lastMessage` of a link-only message has `text: ""`, `fileCount: 0` and the
  resolved `link`.

**Shown.** In the web bubble the link sits above the files and text, with the
shared link component. The reply quote, the pin bar, the phone's action sheet
and the "Replying to" bar are buttons, so they show one plain line and hold no
link: the title, or the state's label. The pins drawer shows the full link under
the pin, outside its button.

**Live updates.** There is no new event, as links are resolved on read. Chat's
web surface fetches its messages, pins and conversations again on
`module-switched` and `permissions-changed`, so a switch or a change of
permission shows at once.

**Notifications don't change.** A message notification never carries message
text, so it never carries the item's title either.

**Not in this Task.** The "Send to chat" button in the other modules comes in
the next Task ("Send to chat from Shopping list, Notes, Tasks and Calendar").
This one added the storage, the API and the display.

## Consequences

- A link can't be added to or removed from a posted message; delete it.
- **Known limit, accepted by the CTO on 2026-12-16:** a linked item that is
  renamed, deleted or made private shows its new state only on chat's next
  fetch: any chat event, opening the conversation, or reconnecting. A link
  never shows a stale title for long, but it isn't pushed.
- Nothing about an item is stored, so a title the owner made private is never
  left in chat.

## Alternatives rejected

- **A table of links:** a message has one link that never changes, so a table
  would add a join for no gain.
- **A SQL `CHECK` for "both or neither":** drizzle-kit would rebuild
  `chat_messages`, which refers to itself.
- **Storing the title and path in the message:** they go stale, and a private
  item's title would stay where others can read it.
- **Editing a link:** it needs a second check and a second event for little
  use; deleting and posting again does it.
- **A different refusal for each case:** it would tell the sender whether a
  private item exists.
- **An event for each change of a linked item:** chat would have to know every
  module's items, which breaks the module boundary.
- **Adding the item's title to the notification:** a notification never
  carries message text, and a title is as private as text.
