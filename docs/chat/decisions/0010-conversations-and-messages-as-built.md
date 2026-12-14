# 0010: Conversations and messages as built

How chat's core was built: the four kinds of conversation, plain-text
messages its authors edit and delete, the routes, the live events and their
audiences, the removed-member handler, and the seams the later chat Tasks
build on.

- **Status:** agreed, 2026-12-14, in [Chat: conversations and messages](/tasks/75a895ea-6080-417a-b5ef-290c0ba99421).

## Context

The [spec](../spec.md) gives the four kinds of conversation and who may do
what. [0001](0001-direct-messages-and-private-rooms.md) keeps direct messages
and private rooms to their members, and [0007](0007-edit-and-delete.md) gives
chat's departures from the default edit and delete.
[live-updates 0006](../../live-updates/decisions/0006-chat-conversation-audiences.md)
gives each conversation's audience. The module contract is in
[modules 0013](../../modules/decisions/0013-module-contract-as-built.md).
Files, replies, mentions, reactions, pins, typing, "Seen by" and
notifications come in later Tasks.

## Decision

**Data model** (migration 0041, `adapters/sqlite/schema.ts`). Three tables,
each with a non-null `family_id`:

- `chat_conversations`: `id`, `kind`, `name`, `created_by`, `direct_key`,
  `created_at`, `updated_at`, `last_message_at`. Checks:
  - `kind` is `general`, `family-room`, `private-room` or `direct`;
  - a room has a name and nothing else does; a name is 1 to 80 characters;
  - only General has no `created_by`;
  - only a direct message has a `direct_key`: both member ids, sorted, joined
    with `:`.
- `chat_conversation_members`: `conversation_id`, `member_id`, `added_by`,
  `added_at`, keyed `(conversation_id, member_id)`. Only private rooms and
  direct messages have rows; General and family rooms are seen by everyone
  with view.
- `chat_messages`: `id`, `conversation_id`, `author_id`, `text`,
  `created_at`, `edited_at`, `deleted_at`, `deleted_by`. Checks: a deleted
  message's text is empty, and `deleted_at` and `deleted_by` are set together.
- Indexes:
  - unique `(family_id)` where `kind = 'general'`: one General per family;
  - unique `(family_id, direct_key)`: one direct message per pair;
  - `(family_id, kind)` on conversations;
  - `(family_id, member_id)` on memberships, for a member's conversations;
  - `(family_id, conversation_id, created_at, id)` on messages, for paging.
- No foreign key cascades. The repository deletes a conversation's messages
  and memberships with it, in one transaction.

**Rules.** `domain/conversation-rules.ts` is the one place the rules live.
The services enforce them, and the responses' `can` flags show them:
`post`, `rename`, `delete`, `addMembers` and `leave` on a conversation,
`edit` and `delete` on a message. A deleted message's flags are all false.

- A direct message is **closed** while one of its members is removed. It
  stays readable; posting answers 409 `conversation-closed`; its authors may
  still edit and delete their own messages.
- A private room's creator renames or deletes it only while a member.
- A message is plain text, 1 to 4,000 characters once trimmed; a room's name
  1 to 80.
- A member added later to a private room sees its whole history.

**Routes**, all under `/api/v1/chat`:

| Route | Access | Does |
|---|---|---|
| `GET /conversations` | view | The conversations the caller sees: General first, then by latest message, or when made, newest first. Makes General on first use. |
| `GET /conversations/:conversationId` | view | One conversation. |
| `POST /rooms` | edit | Makes a family room (201). |
| `POST /private-rooms` | edit | Makes a private room with the caller and at least one other member (201). |
| `POST /direct-messages` | edit | The pair's direct message: 200 if there, 201 if made now. |
| `PATCH /conversations/:conversationId` | edit | Renames a room. |
| `DELETE /conversations/:conversationId` | edit | Deletes a room with its messages (204). |
| `POST /conversations/:conversationId/members` | edit | Adds members to a private room; one already in stays. |
| `DELETE /conversations/:conversationId/membership` | edit | Leaves a private room (204); the last one out deletes it. |
| `GET /conversations/:conversationId/messages` | view | 50 messages a page, newest first, deleted ones included, with an opaque `nextCursor`. |
| `POST /conversations/:conversationId/messages` | edit | Posts a message (201). |
| `PATCH /messages/:messageId` | edit | Edits a message; its author only. |
| `DELETE /messages/:messageId` | edit | Deletes a message (204). |

- A conversation the caller doesn't see answers 404 `not-found`, for a
  Parent or an admin too. So does a message in one, and editing a deleted
  message.
- Seen but not allowed answers 403 `forbidden`.
- A member picked who is removed or unknown answers 422 `validation-failed`
  with the reason `member-not-found`. A direct message with oneself, or a
  private room with nobody else, answers 422 `validation-failed`.

**Live events.** Ids only (`conversationId`, and `messageId` for messages).
Each goes to `audienceOf(conversation)` (`domain/audience.ts`):
`{ kind: "module" }` for General and family rooms, `{ kind: "members" }` with
its members for a private room or direct message. The platform's filter still
drops members with none. Events are published after the commit; one that
would reach nobody isn't sent.

| Event | Sent when | Audience |
|---|---|---|
| `chat.conversation-shown` | A room or direct message is made; members are added | Made: its audience. Added: the added members only |
| `chat.conversation-changed` | A room is renamed; members are added, leave or are removed | Its audience, without the added, leaving or removed members |
| `chat.conversation-hidden` | A room is deleted; a member leaves | Deleted: its audience before the delete. Left: the leaver only |
| `chat.message-posted` | A message is posted | Its audience |
| `chat.message-edited` | A message is edited | Its audience |
| `chat.message-deleted` | A message is deleted; deleting it again sends none | Its audience |

**Removed-member handler.** In the removal's transaction, `memberRemoved`
takes the member out of every private room. A room left with nobody is
deleted with its messages. Their direct messages keep them, which closes
them. Their messages, and the family rooms they made, stay under their name
marked removed. After the commit, each private room they left and each direct
message they were in gets `conversation-changed`, to everyone in it but them.
Module tables point at `members`, so removal keeps the member's row.

**Platform seams.**

- `DataRemoved.afterCommit`: `memberRemoved` and `deleteData` may answer work
  to run once the transaction commits, before files are unlinked. Chat
  publishes its removal events there
  ([modules 0013](../../modules/decisions/0013-module-contract-as-built.md)).
- Members: chat adds no platform port. It reads members through its own small
  `ports/members.ts`, which `chat.module.ts` fills from
  `ModulePlatform.members`, already there: `find` tells a removed member from
  an active one, and `permissionFor` gives the caller's permission on chat.

**Seams for later Tasks** (not built):

- **Replies and mentions:** a nullable `reply_to_id` and a
  `chat_message_mentions` table, in their own migration; `ChatMessage` grows
  additively.
- **Reactions and pins:** their own tables keyed
  `(family_id, message_id, …)`; their events use `audienceOf`.
- **Typing:** an ephemeral `chat.typing` event to `audienceOf`.
- **Seen by and unread counts:** a `chat_read_positions` table. It can't live
  on membership, because General and family rooms have no membership rows.
  The surface's `unreadCount` fills the navigation badge.
- **Notifications:** `notificationTypes`. Recipients come from `audienceOf`
  plus `members.list()`, and `MessageDeletion` and `ConversationDeletion`
  call `withdraw`.
- **Files:** a `chat_message_files` table. The deletions, `memberRemoved` and
  `deleteData` return their files to remove.

### Departures and choices

1. **A Parent or an admin**, not a Parent only, may delete another member's
   message in General or a family room, and delete a family room. The Task's
   Plan said Parent only; [0007](0007-edit-and-delete.md) wins.
2. **General is made when conversations are listed**, as that is the only way
   a client learns its id. Building the module touches no table.
3. **Leaving a private room needs edit**, as 0007 makes view read-only.
4. **Deleting a message already deleted** answers 204 and sends no event, but
   only to someone the rules let delete it; others get 403.
5. **A cursor no page gave** answers 422 `validation-failed`.
6. **When a member leaves,** only the leaver gets `conversation-hidden`; the
   rest get `conversation-changed`. If they were the last, the room is
   deleted and no `changed` goes out.
7. **On member removal,** a private room left empty is deleted with no event,
   as nobody else was in it.
8. **The avatar** beside another member's bubble keeps their member colour;
   the bubble and name stay neutral
   ([design-system 0007](../../design-system/decisions/0007-member-colours.md)).
9. **Chat sits after the calendar** in the module list and the navigation, as
   the design-system spec's order is Shopping, Calendar, Chat, Tasks, Notes.
10. **Permission none and switch-off** need nothing chat-specific: the gate
    answers 403 or 404 and the audience filter drops events. Memberships are
    kept.

## Consequences

- The web asks nothing of the rules: it shows what the `can` flags allow.
- A removed member's direct messages stay closed for good.
- Every later chat event reuses `audienceOf`, so a private conversation's
  events never reach anyone outside it.

## Alternatives rejected

- **Making General at start-up or when the family is made:** a module would
  touch tables outside its own calls, and a module switched on later would
  need it too.
- **Membership rows for General and family rooms:** every new member would
  need adding, and a removed one taking out, in rooms everyone sees anyway.
- **Deleting a removed member's direct messages:** the other member would
  lose their own words.
