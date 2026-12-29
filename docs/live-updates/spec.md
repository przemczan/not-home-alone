# Live updates spec

Changes show up on every open screen as they happen, without a reload, over
one WebSocket with numbered events, filtered per member. The shopping list
also works offline. Open questions are in the [README](README.md#open-questions).

## Transport and events

Decided in [0001](decisions/0001-websocket-with-replay.md):

- One WebSocket per open screen at `/api/v1/events`, authorised like the API:
  the cookie with an Origin check from browsers, the `Authorization` header
  from native apps ([architecture 0007](../architecture/decisions/0007-mobile-app-authentication.md)).
  A socket opened with `Authorization: Bearer` (an app session) has no Origin
  check; it is refused with 401 for a missing or unknown token, and closes
  when its session ends, as a cookie socket does.
- The client subscribes by event type; modules declare which domain events
  reach screens.
- Every event has `type`, `occurredAt` and `sequence`; shapes are zod schemas
  in `packages/contracts`. Events carry ids, not content.
- **Ephemeral events** (chat's typing) have no `sequence`, aren't kept in the
  replay buffer and aren't replayed ([0002](decisions/0002-live-changes-per-module.md)).
- Clients invalidate and refetch the affected queries; they don't patch.
- On reconnect the client sends the stream id and its last `sequence`; the
  server replays from an in-memory buffer, or tells it to refetch everything.
  A server restart starts a new stream, so every client refetches everything.
- **Replay buffer** ([0009](decisions/0009-replay-buffer-size.md)): the last
  30 minutes of events, at most 5,000 (about 2 MB). Further behind, the
  client refetches everything.
- Closed clients get notifications by web push, in the
  [notifications](../notifications/spec.md) domain.

## What is live in each module

From [0002](decisions/0002-live-changes-per-module.md):

| Module | Live | On the next load only |
|---|---|---|
| Shopping list | Lists and items | The history and suggestions |
| Notes | The notes list, checklist items, a banner on an open note | — |
| Chat | Messages, their edits, deletes, reactions, pins and polls; read positions; typing (ephemeral) | — |
| Tasks | Tasks, their status, checklists and comments, points, rewards and purchases (`tasks.task-created`, `task-changed`, `task-done`, `task-undone`, `task-deleted`, `task-shown`, `task-status-changed`, `task-waiting-for-approval`, `task-approved`, `task-sent-back`, `points-changed`, `reward-changed`, `purchase-changed`, `comment-added`, `comment-deleted`) | — |
| Calendar | Events and their comments (`calendar.event-created`, `event-changed`, `event-deleted`, `event-shown`, [calendar 0008](../calendar/decisions/0008-events-core-as-built.md); `calendar.comment-added`, `comment-deleted`, `{ eventId, commentId }`, [calendar 0012](../calendar/decisions/0012-comments-as-built.md)) | — |
| Today | Its cards, from the same events | — |

A member's own settings show on their other devices on the next load, except
their bar in the mobile app, which is live (`bar-changed`, below).

## Who gets an event

From [0003](decisions/0003-permission-filter.md):

- Every event names its module and an **audience**: everyone with view on the
  module, or a list of members. The module sets it when it publishes.
- At sending and at replay, a member gets an event only if the module is on,
  their permission on it is at least view, and they are in the audience. At
  replay the filter uses the permission and the module's state now.
- An integration session gets only events for everyone with view, in the
  modules it may view, and no platform event
  ([integrations](../integrations/home-assistant.md#events)).
- An event of who arrives at a place or leaves it has an audience of its own:
  integration sessions with "Know which places members are at", never a member. It names the member
  and the place, and is left out, at replay too, once the member no longer lets
  connections know, the place is no longer ticked for them or its position is over
  30 minutes old.
- Gaining or losing sight of an item sends that member an item-shown or
  item-hidden event, named by the module; the client refetches, or drops the
  item from its screens and offline copy.
- A change of a member's permission on a module sends them
  permissions-changed; the client refetches that module.
- A member's notifications changing sends them notifications-changed, a
  platform event with no fields and no module. It goes only to the members it
  changed for, when a notification arrives, is read or marked all read, or is
  withdrawn, so their other tabs and devices refetch the list and the unread
  count ([notifications 0004](../notifications/decisions/0004-delivery-as-built.md)).
- A member's bar in the mobile app changing sends them bar-changed, a platform
  event with no fields and no module, so their other devices load it again.
  Saving the picks they already have sends none
  ([mobile-app 0042](../mobile-app/decisions/0042-each-member-picks-their-bar.md)).
- The family's member list changing sends members-changed, a platform event
  with no fields and no module, to the whole family. Accounts sends it once
  the change commits: a member added, joining with an invitation or finishing
  set-up, a one-time password ending a pending set-up, a change to a name,
  username, colour, birthday or avatar, being marked or unmarked admin,
  disabled or enabled, leaving or being removed. A change to a member's own
  language or time zone sends none. The web app and the Android app reload
  their member list, so a new member is named at once rather than shown as
  someone no longer in the family.

| Module | Audience | Shown and hidden |
|---|---|---|
| Shopping list | A private list and its items: the owner. A shared list: everyone with view ([0004](decisions/0004-shopping-list-sharing-events.md)) | Sharing a private list sends list-shown to every member with view |
| Notes | A private note: the owner. A shared note: everyone with view | Making a note private again sends item-hidden to the others, whose screens close it with "This note is no longer shared" ([0005](decisions/0005-notes-hidden-and-saved-events.md)) |
| Chat | A direct message or private room, read positions and typing included: its members. General and family rooms: everyone with view ([0006](decisions/0006-chat-conversation-audiences.md)) | Added: conversation-shown. Left or deleted: conversation-hidden. A removed member gets none, as their sessions end; the others in their rooms get conversation-changed |
| Tasks, Calendar | A private task or event, and its comments: the owner. A shared one: everyone with view ([tasks 0007](../tasks/decisions/0007-private-tasks.md), [calendar 0006](../calendar/decisions/0006-edit-and-delete.md)) | Sharing a private one sends item-shown (`tasks.task-shown` for tasks, [tasks 0009](../tasks/decisions/0009-tasks-core-as-built.md); `calendar.event-shown` for events, [calendar 0008](../calendar/decisions/0008-events-core-as-built.md)); a shared one never turns private, so nothing is hidden |
| Tasks points (`tasks.points-changed`) | The member whose points changed and every Parent ([tasks 0011](../tasks/decisions/0011-approval-and-points-as-built.md)) | — |
| Tasks rewards (`tasks.reward-changed`) | Everyone with view ([tasks spec](../tasks/spec.md#rewards)) | — |
| Tasks purchases (`tasks.purchase-changed`) | The buyer and every Parent ([tasks spec](../tasks/spec.md#rewards)) | — |

- **A note saved by another member:** the event carries the note id, the new
  version and who saved, never the text; the banner reads "Saved by Anna"
  ([0005](decisions/0005-notes-hidden-and-saved-events.md)).

### Notes events

Each notes event carries ids only: the note's, and an item's for checklist
events. `note-saved` also names who saved it (`savedBy`) and the version the
note now is (`version`), so an open note can tell another member's save from
its own and show "Saved by {name}".

| Event | Sent when | Audience |
|---|---|---|
| `notes.note-created` | A member makes a note | The owner, as a new note is private |
| `notes.note-saved` (`savedBy`, `version`) | A note's title and text are saved | A private note: the owner. A shared note: everyone with view |
| `notes.checklist-item-added`, `-changed`, `-ticked`, `-unticked`, `-moved`, `-deleted` (`noteId`, `itemId`) | An item of a note's checklist is added, has its text or indent changed, is ticked, unticked, moved or deleted; a repeated tick or untick sends none | A private note: the owner. A shared note: everyone with view |
| `notes.note-recoloured` (`noteId`) | A note's colour is changed | A private note: the owner. A shared note: everyone with view |
| `notes.note-filed` (`noteId`) | A member files, pins or archives a note | Only that member's own devices |
| `notes.folder-saved` (`folderId`) | A member makes, renames or recolours a folder | Only that member's own devices |
| `notes.folder-deleted` (`folderId`) | A member deletes a folder | Only that member's own devices |
| `notes.note-shown` | The owner shares a private note | Everyone with view |
| `notes.note-hidden` | The owner makes a shared note private again | Everyone with view |
| `notes.note-deleted` | A note is deleted | Whoever saw it: the owner if it was private, everyone with view if it was shared |

- `note-hidden` goes to the whole module audience, the owner included, not
  only to the members who lose the note. The owner's open note ignores it and
  stays open; the others' close with "This note is no longer shared." and the
  note leaves their notes list.
- Sharing a shared note, or making a private note private, sends nothing.

### Chat events

Each chat event carries ids only: `conversationId`, and `messageId` for
message events. Its audience is `audienceOf(conversation)`: everyone with view
for General and a family room, its members for a private room or direct
message ([chat 0010](../chat/decisions/0010-conversations-and-messages-as-built.md),
[0011](../chat/decisions/0011-replies-reactions-pins-and-typing-as-built.md)).
An event that would reach nobody isn't sent.

| Event | Sent when | Audience |
|---|---|---|
| `chat.conversation-shown` | A room or direct message is made; members are added to a private room | Made: its audience. Added: the added members only |
| `chat.conversation-changed` | A room is renamed; members are added to a private room, leave it or are removed; a member of a direct message is removed | Its audience, without the added, leaving or removed members |
| `chat.conversation-hidden` | A room is deleted; a member leaves a private room | Deleted: its audience before the delete. Left: the leaver only |
| `chat.message-posted` | A message is posted | Its audience |
| `chat.message-edited` | A message is edited | Its audience |
| `chat.message-deleted` | A message is deleted | Its audience |
| `chat.reactions-changed` | A reaction is given or taken off | Its audience |
| `chat.pins-changed` | A message is pinned or unpinned; a pinned message is deleted | Its audience |
| `chat.read-position-changed` | A member's read position moves (`conversationId`, `memberId`); a member is removed who had a position in General or a family room | Its audience |
| `chat.poll-changed` | A member votes, changes or takes back their vote; a poll is closed | Its audience |
| `chat.typing` | A member is typing (`conversationId`, `memberId`) | Its audience; ephemeral |

- Deleting a message already deleted sends nothing. Pinning a pinned message,
  unpinning one that isn't, giving or removing a reaction already so, voting
  the same again and closing a closed poll send nothing.
- `chat.typing` is **ephemeral**: no `sequence`, never buffered, never
  replayed. Clients send it over REST, as the socket only takes `subscribe`,
  and the server publishes it at once, at most one per member per conversation
  every 2 seconds ([chat 0011](../chat/decisions/0011-replies-reactions-pins-and-typing-as-built.md)).
- `chat.read-position-changed` is a normal sequenced event, sent after the
  commit. It isn't sent when posting moves the author's own position: the web
  refetches read positions on `chat.message-posted`. On a member's removal it
  is sent for each General or family room where they had a position
  ([chat 0012](../chat/decisions/0012-seen-by-unread-and-notifications-as-built.md)).
- The last member to leave a private room deletes it: they get
  `conversation-hidden`, and no `conversation-changed` goes out.
- A private room left empty by a member's removal is deleted with no event,
  as nobody else was in it.

## How the web reacts

- Most events invalidate the queries their module names (`liveQueries`).
- A module's Today card is kept current by the module's `liveQueries`, with no
  events of its own ([modules](../modules/spec.md#today-cards)).
- An event that changes no query, such as `chat.typing`, goes to the web
  surface's `liveHandlers`, by type. The provider subscribes to those types
  too.
- When the provider stops the socket, as on sign-out, it calls each surface's
  `liveReset`, so a handler's state doesn't outlive the member
  ([chat 0011](../chat/decisions/0011-replies-reactions-pins-and-typing-as-built.md)).

## Offline shopping list

From [0007](decisions/0007-shopping-list-offline-queue.md) and
[0008](decisions/0008-shopping-list-offline-merge.md); only the shopping list
works offline ([product 0011](../product/decisions/0011-across-modules.md)).

- A service worker caches the app. The lists a member opened, and their
  pinned lists, are kept in IndexedDB.
- **Offline:** adding an item, ticking or unticking, and editing an item's
  fields go into an outbox in IndexedDB, each with an id made on the device.
  Deleting, clearing bought items and list changes need a connection.
- **On reconnect:** the outbox is sent in order through the normal API
  routes, which ignore an id already applied; then the lists are refetched.
- **Repeats:** an add carries the item's `id`, made on the device; a tick,
  untick or edit carries an `Idempotency-Key` header. The server keeps the
  keys it applied in `shopping_applied_changes` for 30 days, so a repeat
  answers the item as it is now with no second effect, and the device never
  sends an outbox entry older than 30 days.
- **Merge:**
  - fields (name, quantity, unit, category, note): the change the server
    receives last wins;
  - tick on tick: the first tick stays, with its buyer and time;
  - untick: the change the server receives last wins;
  - new items are always added, never merged by name;
  - a change to an item deleted or cleared meanwhile, on a list now private
    to someone else or archived, or after losing edit, is dropped; the member
    sees "N offline changes couldn't be applied", with the items.
- Signing out clears the member's offline copy and outbox.

## The mobile app

The native mobile app uses the same socket and events, with its bearer
token, which the server already accepts on the socket ([architecture 0006](../architecture/decisions/0006-api-shape-and-versioning.md#how-a-native-mobile-app-uses-it)).
