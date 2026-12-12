# Live updates

How a change one member makes reaches every other open screen, and the mobile
app later, without a reload; and how the shopping list works offline.

- [spec.md](spec.md): the transport, what is live per module, who gets an event, the replay buffer and the offline shopping list.

## Decisions

- [0001-websocket-with-replay.md](decisions/0001-websocket-with-replay.md): one WebSocket at `/api/v1/events`, numbered events, replay on reconnect.
- [0002-live-changes-per-module.md](decisions/0002-live-changes-per-module.md): every change another member can see is live; typing is ephemeral.
- [0003-permission-filter.md](decisions/0003-permission-filter.md): events filtered on the server per member, by audience; shown and hidden events.
- [0004-shopping-list-sharing-events.md](decisions/0004-shopping-list-sharing-events.md): a private list's events reach its owner; sharing sends list-shown.
- [0005-notes-hidden-and-saved-events.md](decisions/0005-notes-hidden-and-saved-events.md): a note made private leaves others' screens; a save names who saved.
- [0006-chat-conversation-audiences.md](decisions/0006-chat-conversation-audiences.md): a private conversation's events, read positions included, reach only its members.
- [0007-shopping-list-offline-queue.md](decisions/0007-shopping-list-offline-queue.md): offline adds, ticks and edits wait in an outbox on the device.
- [0008-shopping-list-offline-merge.md](decisions/0008-shopping-list-offline-merge.md): offline changes merge field by field, the last received winning.
- [0009-replay-buffer-size.md](decisions/0009-replay-buffer-size.md): the replay buffer keeps 30 minutes of events, at most 5,000.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): the transport and the API.
- [modules](../modules/README.md): which events a module publishes.
- [notifications](../notifications/README.md): web push and reminders, for closed apps.
- [the-office-code-architecture.md](../architecture/research/the-office-code-architecture.md#live-updates): how the-office pushes live updates, and its catch-up gap; [the-office-stack.md](../architecture/research/the-office-stack.md#live-updates-transport--carry-over-adapt-catch-up): WebSocket against Server-Sent Events.
- Reference: the-office's WebSocket event stream (`apps/service/src/platform/`, `packages/contracts/src/`).

## Open questions

None yet.
