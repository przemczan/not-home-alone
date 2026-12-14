# 0012: Seen by, unread counts and notifications as built

How chat's read positions, unread counts, "Seen by" and notifications were
built: the table, the start rule, the routes and the live event, the three
notification types, one notification per conversation, the withdrawals and
`markRead`.

- **Status:** agreed, 2026-12-14, in [Chat: read positions, unread counts and notifications](/tasks/62cd6dff-9e97-4bcc-b568-83de683cf258).

## Context

[0005](0005-seen-by.md) decided that each member has a read position per
conversation, giving "Seen by", the unread count and the "New messages" line,
and [0006](0006-no-email.md) that chat sends no email.
[0010](0010-conversations-and-messages-as-built.md) and
[0011](0011-replies-reactions-pins-and-typing-as-built.md) built the
conversations, messages and mentions. The [spec](../spec.md) gives the rules;
[notifications](../../notifications/spec.md) and
[live-updates](../../live-updates/spec.md) give the platform's side.

## Decision

**Data model**, `chat_read_positions` (`adapters/sqlite/schema.ts`): `family_id`,
`conversation_id`, `member_id`, `message_id`, the message's `created_at` and
`updated_at`, keyed `(conversation_id, member_id)`.

- The table is separate from the memberships: General and family rooms have no
  membership rows, yet every member has a position there.
- The message's `created_at` is copied into the row, so unread messages are
  counted by comparing it with `chat_messages.created_at` without a join.
- Positions are deleted with their conversation, on leaving a private room
  (the leaver's), when a member is removed (all theirs) and by `deleteData`
  (the whole family).

**Rules.**

- A position is set only by that member, with view, even in a closed direct
  message. It only moves forward: a message at or before the current one
  changes nothing. The message must be in the conversation, else 404; a
  deleted message may be read.
- Posting a message moves the author's own position to it, in the same
  transaction, and sends no event: the web refetches read positions on
  `chat.message-posted`.
- Unread messages are others' messages, not deleted, after the position. With
  no position they start at the member's starting point: the later of when they
  joined the family (`FamilyMember.joinedAt`) and, in private rooms and direct
  messages, when they were added. A member added later sees the history but not
  as unread, and a new family member doesn't find General full of unread
  messages. `firstUnreadMessageId` is the oldest unread message.
- "Seen by" is worked out for the conversation's current audience. The web
  hides the viewer, the author under their own message and removed members.

**Routes**, under `/api/v1/chat`, all needing view; a conversation the caller
can't see answers 404, a Parent or an admin too.

| Route | Does |
|---|---|
| `PUT /conversations/:id/read` with `{ messageId }` | Moves the caller's position; answers `{ lastReadMessageId, unreadCount }`. |
| `GET /conversations/:id/read-positions` | `{ readPositions: [{ memberId, messageId, readAt }] }`. |
| `GET /unread-count` | `{ count }` over every conversation the caller sees. |

A conversation response gains `unreadCount`, `lastReadMessageId` and
`firstUnreadMessageId`.

**Live event.** `chat.read-position-changed` (`conversationId`, `memberId`) is a
normal sequenced event to the conversation's audience, after the commit. It is
sent when the PUT moves a position, and from the removed-member handler for each
General or family room where the removed member had a position.

**Notifications**, three types in chat's module definition, all on by default,
each with a settings label, in the app and by web push only
([0006](0006-no-email.md)):

| Type | Item id | For |
|---|---|---|
| `chat.room-message` | the conversation id | General and family rooms |
| `chat.private-message` | the conversation id | Private rooms and direct messages |
| `chat.mention` | the message id | A member the message mentions, instead of the message type |

- Recipients are the conversation's audience (active members for General and
  family rooms, the conversation's members otherwise), minus the author. The
  platform then drops members with chat off, permission none or the type off,
  and applies quiet hours. `itemVisibleTo` is checked again at delivery: for a
  message type the conversation exists and the member sees it; for a mention
  the message exists, isn't deleted and its conversation is visible.
- **One per conversation.** Before each new message's notification, the
  recipients' earlier rows for that conversation are withdrawn, then one
  `notify` goes to each group of recipients with the same unread count. The
  push tag `chat:<conversationId>` makes it replace the older push on the
  device. Mention rows are keyed by message, so they stay.
- **No message text.** Params: `context` (general, room or direct),
  `conversation` (the room's name), `author` (the display name when sent) and
  `count` (the recipient's unread count). A message's title is "General", the
  room's name or, for a direct message, the author's name; its body is
  "{{count}} new messages, the latest from {{author}}", or "{{count}} new
  messages" in a direct message, with plurals. A mention's title is
  "{{author}} mentioned you" and its body "in General", "in {{conversation}}"
  or "in a direct message". The link is `/chat/<conversationId>`.
- Sent after the commit through the `ChatNotifications` port (adapter
  `PlatformChatNotifications`), and never fails the request.

**Withdrawals.**

- Deleting a message withdraws its mention notifications, and each member's
  message notification for the conversation once their unread count there is 0.
- Deleting a conversation withdraws the conversation's id and its mentioned
  messages' ids for everyone; the ids are collected before the delete.
- Leaving a private room withdraws the leaver's notifications for it and for its
  mentions. A removed member's notifications are already deleted by the platform.

**Reading marks them read.** When the PUT moves a position, chat calls the
platform's new `ModuleNotifications.markRead({ moduleKey, itemIds, memberId })`
with the ids of the mentions at or before the new position, plus the
conversation id once the member's unread count reaches 0. It uses
`NotificationStore.markItemsRead(memberId, moduleKey, itemIds, at)`, which marks
that member's unread rows of those items read and returns how many changed. The
platform publishes `notifications-changed` to that member only when at least one
row changed ([modules 0013](../../modules/decisions/0013-module-contract-as-built.md),
[notifications](../../notifications/spec.md)).

**Platform members.** `FamilyMember` and `ModuleMember` have `displayName`, so
a notification shows the author's name as it was when sent, and `joinedAt`
(from `members.created_at`), where unread starts for a member who never read a
conversation.

## Consequences

- A member added to a private room later never finds the history unread.
- A member's notifications for a conversation are one row, so the list and the
  device show the latest count, not a pile.
- **Known gap:** a member reading on one device can still get a push on
  another, as the server doesn't track what is on screen.
- Posting sends no read-position event, so another client learns the author's
  position from the refetch after `chat.message-posted`.

## Alternatives rejected

- **Positions in the membership rows:** General and family rooms have none.
- **A join on messages to compare positions:** copying `created_at` keeps the
  unread count to one table and an index.
- **Counting an unread backlog for everyone from the start:** a new member
  would find General full of unread messages.
- **Message text in the notification:** it would put private text on a lock
  screen and in the notification rows.
- **A notification per message:** a busy conversation would bury the list.
