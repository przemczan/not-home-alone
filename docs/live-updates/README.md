# Live updates

How a change one member makes reaches every other open screen, and the mobile
app later, without a reload.

- [spec.md](spec.md): the transport, the event shape and catch-up, and what is known about live updates.

## Decisions

- [0001-websocket-with-replay.md](decisions/0001-websocket-with-replay.md): one WebSocket at `/api/v1/events`, numbered events, replay on reconnect.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): the transport and the API.
- [modules](../modules/README.md): which events a module publishes.
- [the-office-code-architecture.md](../architecture/research/the-office-code-architecture.md#live-updates): how the-office pushes live updates, and its catch-up gap; [the-office-stack.md](../architecture/research/the-office-stack.md#live-updates-transport--carry-over-adapt-catch-up): WebSocket against Server-Sent Events.
- Reference: the-office's WebSocket event stream (`apps/service/src/platform/`, `packages/contracts/src/`).

## Open questions

- Which changes are live in each module, and which only show on the next load? (Grilling)
- How are the shopping list's offline changes queued and their conflicts resolved? Offline for the shopping list only is [decided](../product/decisions/0011-across-modules.md); asked from [shopping-list](../shopping-list/README.md#open-questions). (Grilling)
- When an owner shares a private shopping list ([shopping-list 0001](../shopping-list/decisions/0001-private-lists.md)), how do other members' open screens and offline copies get the list and its items, and how does a private list's event reach only its owner? (Grilling)
- When a note's owner makes a shared note private again ([notes 0001](../notes/decisions/0001-private-by-default.md)), how do other members' open screens drop it, and does the event behind the "saved by another member" banner ([notes 0003](../notes/decisions/0003-version-check-on-save.md)) carry who saved and the new version? Asked from [notes](../notes/README.md#open-questions). (Grilling)
- Where do push notifications live: a domain of their own for web push and, later, the mobile app's push? Web push is separate from the socket ([0001](decisions/0001-websocket-with-replay.md)). (Grilling)
- How do a private room's or direct message's events, and the read positions behind "Seen by", reach only the conversation's members, and how do a new member's screens get the room and a leaving member's drop it ([chat 0001](../chat/decisions/0001-direct-messages-and-private-rooms.md), [chat 0005](../chat/decisions/0005-seen-by.md))? Asked from [chat](../chat/README.md#open-questions). (Grilling)
- How is a task reminder sent at the time its member chose, and how does it respect quiet hours ([tasks 0006](../tasks/decisions/0006-reminders.md))? Asked from [tasks](../tasks/README.md). (Grilling)
- How is a calendar reminder sent at its event's real moment, up to 3 per member per event plus birthday reminders, how does it respect quiet hours, and how are reminders moved when an event or its repeats change ([calendar 0005](../calendar/decisions/0005-reminders.md))? Asked from [calendar](../calendar/README.md). (Grilling)
- Does a live update respect permissions, so a member only gets events for what they may see? (Task)
- How many events, or how many minutes, does the replay buffer keep before a client must refetch everything? (Task)
