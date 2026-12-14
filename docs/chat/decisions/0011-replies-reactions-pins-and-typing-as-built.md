# 0011: Replies, reactions, pins and typing as built

How chat's replies, @mentions, reactions, pins and typing line were built:
the tables, the routes, the live events and their audiences, typing over REST
with an ephemeral event, the web's `liveHandlers` and `liveReset`, the mention
token and the reaction set, and where the build left the Plan.

- **Status:** agreed, 2026-12-14, in [Chat: replies, @mentions, reactions, pins and the typing line](/tasks/374baf50-b213-444b-84f2-a2285b41b711).

## Context

[0010](0010-conversations-and-messages-as-built.md) built conversations and
messages and left seams for these. The [spec](../spec.md) gives the rules.
Mentions are `<@memberId>` tokens
([design-system 0014](../../design-system/decisions/0014-comments-and-mentions.md)),
and reactions are emoji drawn by the device's font
([design-system 0009](../../design-system/decisions/0009-emoji.md)).
[live-updates 0002](../../live-updates/decisions/0002-live-changes-per-module.md)
makes typing an ephemeral event. Notifications for mentions are not built here;
the next Task sends them.

## Decision

**Data model** (migration 0042, `adapters/sqlite/schema.ts`), each table with
a non-null `family_id`:

- `chat_messages` gains a nullable `reply_to_id`, a reference to
  `chat_messages(id)` with `ON DELETE set null`.
- `chat_message_mentions`: `conversation_id`, `message_id`, `member_id`, keyed
  `(message_id, member_id)`. Indexes on `(family_id, member_id)` and
  `(family_id, message_id)`.
- `chat_message_reactions`: `conversation_id`, `message_id`, `member_id`,
  `emoji`, `created_at`, keyed `(message_id, member_id, emoji)`. Index on
  `(family_id, message_id)`.
- `chat_message_pins`: `conversation_id`, `message_id` (the key, so one pin per
  message), `pinned_by`, `pinned_at`. Index on
  `(family_id, conversation_id, pinned_at)`.
- Messages are soft-deleted, so a reply's target row stays. Deleting a message
  deletes its mentions, reactions and pin in the same transaction. A
  conversation's deletion, the last member leaving and `deleteData` delete all
  these rows with the messages. A removed member's reactions, pins and
  mentions stay under their id.

**Rules** (`domain/`).

- `replies.ts`: a quote is the target's author and the first 200 characters of
  its text, counted by code point, tokens kept; `null` text and `deleted: true`
  once it is deleted. The target must be in the same conversation and not
  deleted, else 404 `not-found`. Editing a message never changes its target.
- `mentions.ts`: of the ids the text names, keep each once, in order of first
  mention, if the member is active, isn't the author and is in the
  conversation's audience. Other tokens stay in the text, never an error.
  Posting and editing both rebuild the mentions.
- `reactions.ts` (in the contracts): the fixed set, six quick (👍 ❤️ 😂 😮 😢 🙏)
  and the rest in five groups: smileys, hearts, hands, celebration, everyday.
  A member may give several emoji to a message; each is a toggle. Reactions
  are listed per emoji, in the order each was first given.
- `conversation-rules.ts` gives the `can` flags `reply`, `react` and `pin` on a
  message, and `mayType`. All need edit, and are false on a deleted message.
  A closed direct message answers 409 `conversation-closed` to reply, react,
  remove a reaction, pin, unpin and type.
- Anyone with edit pins or unpins any pin. There is no limit. Pinning a pinned
  message, or unpinning one that isn't, answers 204 and sends no event, as does
  giving or removing a reaction that is already so.
- A conversation or message the caller doesn't see answers 404, a Parent or an
  admin too.

**Routes**, added under `/api/v1/chat`:

| Route | Access | Does |
|---|---|---|
| `POST /conversations/:conversationId/messages` | edit | Takes an optional `replyToId`. |
| `PUT /messages/:messageId/reactions/:emoji` | edit | Gives the caller's reaction (204). The emoji is URL-encoded. |
| `DELETE /messages/:messageId/reactions/:emoji` | edit | Takes it off (204). |
| `PUT /messages/:messageId/pin` | edit | Pins the message (204). |
| `DELETE /messages/:messageId/pin` | edit | Unpins it (204). |
| `GET /conversations/:conversationId/pins` | view | The pinned messages, the latest pinned first. |
| `POST /conversations/:conversationId/typing` | edit | Tells the others the caller is typing (204). |

- `ChatMessage` gains `replyTo`, `mentionIds`, `reactions`, `pinned` and
  `can.reply`, `can.react`, `can.pin`. `ChatConversation` gains `pinnedCount`.
- An emoji outside the set answers 422 `validation-failed` with the reason
  `unknown-reaction`.

**Live events.** Ids only. Each goes to `audienceOf(conversation)`, after the
commit, except typing. The platform's filter drops members with permission none,
and nothing is sent while chat is off.

| Event | Sent when | Audience |
|---|---|---|
| `chat.reactions-changed` (`conversationId`, `messageId`) | A reaction is given or taken off | Its audience |
| `chat.pins-changed` (`conversationId`, `messageId`) | A message is pinned or unpinned; a pinned message is deleted | Its audience |
| `chat.typing` (`conversationId`, `memberId`) | A member types; see below | Its audience |

**Typing over REST, with an ephemeral event.** The socket only accepts
`subscribe` from clients, so the client sends typing with
`POST .../typing`. The server publishes `chat.typing` as an ephemeral event: no
sequence, never buffered, never replayed
([live-updates](../../live-updates/spec.md#transport-and-events)). It is
published at once, not after a commit, as nothing is stored. The server keeps,
in memory, when each member last told each conversation, and a repeat within
2 seconds sends nothing; old entries are pruned on each call. The audience
includes the typer, so the web never shows the viewer as typing.

**Web.**

- `WebSurface.liveHandlers` takes the events that change no query, by type.
  The provider subscribes to their types too and gives each event to its
  handler. Chat's `chat.typing` handler feeds a store outside React
  (`typing-store.ts`). The other new events refetch the conversation's
  messages and pins through `liveQueries`.
- `WebSurface.liveReset` is called when the provider stops the socket, as on
  sign-out, so chat clears its typing store and nothing of one member's outlives
  them.
- The composer sends typing at most every 3 seconds while the text isn't
  blank. The typing line shows a member for 5 seconds after their last event,
  and clears them when the refetched messages show a newer message by them.

**Design system.** `MentionText`, `MentionTextarea`, `MessageQuote`,
`ReactionChips` and `ReactionPicker`; `MessageBubble` gains `quote`,
`reactions`, `pinned` and `highlighted`; `MentionInput` is built on
`MentionTextarea`; icons `reply` and `smile-plus`
([design-system spec](../../design-system/spec.md#chat)).

### Departures from the Plan

1. **Token parsing and the emoji check are in the HTTP adapter.** The
   module-boundaries lint rule forbids domain and application importing the
   contracts. The adapter reads the tokens and checks the emoji, and the domain
   filters the ids.
2. **The pinned bar** reads "1 pinned message" or "3 pinned messages", a
   pluralised phrase with Polish plurals, instead of "Pinned messages (3)".
3. **`liveReset` was added** beside `liveHandlers`, so chat clears its typing
   store on sign-out.
4. **The typing line clears from the refetched messages.** `message-posted`
   carries no author, so it is cleared when the refetched messages show a newer
   message by that member.
5. **A quote whose original row is gone can't happen:** messages are
   soft-deleted, and a hard delete takes the whole conversation. Such a row
   would show `replyTo: null`.
6. **An over-length text** is 400 from the request schema, as before.

## Consequences

- A reply keeps its quote for good, but never the text of a deleted message.
- A pin is a conversation-wide fact, so one member's pin shows for all.
- Typing is lost across a server restart and costs no storage; at most one
  event per member per conversation every 2 seconds reaches the socket.
- With more than one server process, the throttle would be per process.

## Alternatives rejected

- **Typing over the socket:** the socket takes only `subscribe` from clients,
  and a second input path would need its own limits and checks.
- **Storing typing:** it is worth a few seconds, and must not outlive them.
- **Storing display names in the text:** a rename or a removal would leave the
  old name in every message.
- **Free emoji for reactions:** a fixed set keeps the picker, the font and the
  checks simple ([design-system 0009](../../design-system/decisions/0009-emoji.md)).
