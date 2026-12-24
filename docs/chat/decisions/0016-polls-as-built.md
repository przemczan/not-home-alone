# 0016: Polls as built

How family polls in chat were built: a poll is a message, its three tables,
voting and closing, the notification, and what the web and Android show.

- **Status:** agreed, 2026-12-22: the product choices with the user, the storage with the CTO, in [Chat: family polls](/tasks/5f83c8bc-b99c-49ea-8c9b-2fabe1d26876).

## Context

Members want to ask the family a question and let everyone vote, and to turn a
chosen date into an event. Polls weren't in
[product 0008](../../product/decisions/0008-chat-scope.md), which now lists
them. The user decided who votes, who closes, that closing notifies, that none
of the extras are built, and that Android is a Task of its own. The
[spec](../spec.md#polls) gives the rules.

## Decision

**A poll is a message.** The question is the message's text: 1 to 120
characters, an event title's limit, with no mention token, so no `<@id>` ends up
in an event's title. Replies, pins and `lastMessage`
show it with no extra work. It has no files and no link, isn't a reply and can't
be edited, as its votes answer the question as it was asked.

**Data model**, three tables in migration `20261223191818_chat_polls.sql`
(`adapters/sqlite/schema.ts`), with no change to `chat_messages`: `chat_polls`,
`chat_poll_options` and `chat_poll_votes`.

- Each has `family_id`, `conversation_id` and `message_id`, with an index on
  family and message, as `chat_message_reactions` does.
- The foreign keys don't cascade, and a deleted message keeps its row. So
  `deleteConversation`, `deleteMessages` and `deleteChatData` each delete votes,
  then options, then polls, before the messages.
- A date option is stored as written, on the family's clock, so changing the
  family's time zone doesn't move it.

**Voting and closing.** `VoteInPoll` replaces the member's whole set in one
transaction, which checks that the poll is open, that every option belongs to
it and that a poll of one choice gets at most one. Voting takes what reacting
does. `ClosePoll` follows the rule of deleting the message, and a closed poll
never opens again.

**Live updates.** `chat.poll-changed` carries ids only, and the web fetches the
conversation's messages and pins again.

**Notification.** `chat.poll-closed` is sent after the commit and never fails
the closing. It is keyed by the message, as a mention is. A poll may close long
after its message was read, so `PUT …/read` marks read the closed polls up to
the read position even when the position doesn't move; no read-position event
goes out then. The web marks read again when a poll it shows is closed.

**On the web**, a vote saves on tap and shows at once, put back if it fails, and
votes are sent one after another, as each is the whole set. "Make an event" uses
the shell's `newEvent`
([modules 0020](../../modules/decisions/0020-new-event-through-the-shell.md)).

**Not in this version:** anonymous polls, a closing time, options added by
others, reopening.

**On Android**, the [spec](../spec.md#polls-on-the-phone) gives the screens,
and "Make an event" uses `ModuleEntry.newEvent`
([mobile-app 0031](../../mobile-app/decisions/0031-new-event-form-through-the-shell.md)).

## Consequences

- A wrong question or option means deleting the poll and posting it again,
  which loses its votes.
- Anyone who sees the conversation sees each member's vote, so there is no
  secret ballot.
- An event made from a private conversation's poll is shared with the family
  unless the member marks it private in the form.

## Alternatives rejected

- **A kind of item of its own, outside messages:** replies, pins, the last
  message, notifications and the Android app would each need extra work.
- **Columns on `chat_messages`:** options and votes are lists.
- **A route per option to vote and take back:** a change in a poll of one
  choice would take two requests, and could leave two votes or none.
- **The question in the closing notification:** a notification never carries
  message text.
