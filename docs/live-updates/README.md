# Live updates

How a change one member makes reaches every other open screen, and the mobile
app later, without a reload.

- [spec.md](spec.md): what is known about live updates.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): the transport and the API.
- [modules](../modules/README.md): which events a module publishes.
- Reference: the-office's WebSocket event stream (`apps/service/src/platform/`, `packages/contracts/src/`).

## Open questions

- Which transport: WebSocket as in the-office, Server-Sent Events, or both? (Research)
- Which changes are live in each module, and which only show on the next load? (Grilling)
- How does a screen catch up after being offline, such as a phone in a shop with poor signal? (Grilling)
- Does the shopping list work offline and sync later, and how are conflicting edits resolved? (Grilling)
- Are push notifications part of live updates, or a domain of their own, for web and the mobile app? (Grilling)
- Does a live update respect permissions, so a member only gets events for what they may see? (Task)
