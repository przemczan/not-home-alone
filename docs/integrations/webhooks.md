# Webhooks

How an admin sends chosen events to another address, how a receiver checks and
uses them, and when the server retries or gives up. Webhooks is a module, as
[architecture 0018](../architecture/decisions/0018-webhooks-and-home-assistant-later.md)
says; only admins see it. Like every module it starts on, and it sends nothing
until an admin makes a webhook. Its screens are in the web app, in Settings ›
Integrations and on a page of each webhook.

## Making one

- A name, an address, and the events to send. The **signing secret** is made by
  the server, shown once and stored sealed; **New secret** signs with both the
  old and the new for a day.
- **Send a test** sends a `webhooks.test` event and shows the status answered.
- At most 10 webhooks.

## Events to choose

| On screen | Event types |
|---|---|
| A task is added | `tasks.task-created`, `tasks.task-shown` |
| A task is done | `tasks.task-done` |
| A chore waits for approval, is approved, is sent back | `tasks.task-waiting-for-approval`, `-approved`, `-sent-back` |
| An event is added, changed, deleted | `calendar.event-created` and `-shown`, `-changed`, `-deleted` |
| A shopping item is added, bought | `shopping-list.item-added`, `-ticked` |
| Someone arrives at a place | `location.member-arrived-at-place` |
| Someone leaves a place | `location.member-left-place` |

- **The two about places** tell only of the places a Parent ticked, and follow each
  [member's choice](home-assistant.md#who-chooses).
- **A webhook on the ended home or away events** stays and gets none of them. The
  upgrade takes those choices off, so it may have no events left, and marks it with
  `setUpAgain` until an admin saves its events or sends `{ "setUpAgain": false }`.
  Admins are told once which ones
  ([0008](decisions/0008-places-for-connections.md#how-home-or-away-ends-user)). The
  web app's "Set up again" badge isn't [built yet](/tasks/7a342dca-db93-4b33-b8a9-d3f5f28fdf6a).
- Only events for everyone with view are sent, so nothing about a private item.
- Notes, Chat, Documents and members' positions have no events here.

## The request

A `POST` in the [Standard Webhooks](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
form, so a receiver can use a ready library:

```http
POST /your-address
content-type: application/json
webhook-id: 6d0c…
webhook-timestamp: 1798243200
webhook-signature: v1,K5oZ…

{
  "type": "tasks.task-approved",
  "timestamp": "2026-12-26T00:00:00Z",
  "data": {
    "familyId": "…",
    "taskId": "…",
    "read": "/api/v1/tasks/…"
  }
}
```

- **The signature** is the base64 of HMAC-SHA256 over
  `{webhook-id}.{webhook-timestamp}.{body}`, with the part of the secret after
  `whsec_`, base64-decoded, as the key. A receiver refuses a timestamp more
  than 5 minutes off. Each try has a new timestamp and the same id.
- **What it tells:** ids only. A receiver that needs the title reads `read` with
  an [integration session](home-assistant.md)'s token. One that only needs to
  know that something happened needs no token. An event about a place has
  `memberId` and `placeId`, and reads `/api/v1/integrations/places`. A shopping item's `read` is its list. An event about a deleted item has
  no `read`.
- **Home Assistant's own webhook trigger** can receive these, but checks no
  signature and answers 200 even for an unknown address. The
  [integration](home-assistant.md) is the better way.

## Addresses

- `https://` anywhere on the public internet, any port.
- **The home network** is allowed when the admin ticks "This address is in my
  home network" for that webhook; `http://` is allowed only there. Without the
  tick, a name that leads to a private address is refused, at every delivery.
- The server's own machine by loopback, link-local, multicast and unspecified
  addresses are always refused: the proxy's own admin address may be there. A
  service on the same machine is reached by its home-network address.
- Redirects aren't followed. Only the status is read, never the body.

## None lost

- An event is written to the outbox in the same transaction as the change it
  tells about, and only if a webhook wants it. A restart goes on from there.
- Delivery is **at least once** and in no promised order. A receiver skips a
  `webhook-id` it has seen.
- **A restored backup** drops what waited in it: that happened long ago, and may
  have been sent since.

## Retries and giving up

- A 2xx within 10 seconds is delivered. Anything else is tried again after
  1 minute, 5 minutes, 30 minutes, 2, 6, 12 and 24 hours, each a little varied:
  8 tries in about 45 hours. Then that event is given up. A `Retry-After` of up
  to a day is followed.
- **Events about a place are given up after 10 minutes**, a restart included, as
  a late "someone arrived" does harm. One still waiting is dropped once the member
  turns the choice off or the place is unticked.
- **410 Gone** switches the webhook off at once.
- **Failing for 5 days** with nothing delivered switches it off, at the first
  try that fails after them. In both cases
  admins get an [admin alert](../notifications/spec.md#admin-alerts), and
  switching it on again starts with new events.
- **A secret that can't be opened**, such as after the server's secret key was
  replaced, counts as a failed try (`secret-unreadable`) and nothing is sent. A
  new secret mends it.
- At most 1,000 events wait per webhook; past that the oldest is given up.
- The screen shows Working, Failing since …, or Switched off, and the last 50
  deliveries with their event type, time, tries and status.
- **Clean-up:** a delivery is deleted 7 days after it was delivered or given up,
  by the hourly chores.
- One request at a time per webhook and 2 in all, to spare a small server.
