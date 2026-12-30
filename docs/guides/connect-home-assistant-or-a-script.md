# Connect Home Assistant or a script

For an admin who wants Home Assistant, or a script of their own, to read the
family's shared events, tasks and shopping lists, and perhaps send a
notification or make a task.

The NotHomeAlone integration for Home Assistant is a project of its own and
isn't part of this server. This guide makes the connection it needs, and shows
how a script uses one.

## What address it needs

Any address the other side reaches. Home Assistant at home can use your normal
`https://` address, from [Caddy](reach-it-with-a-domain-caddy.md) or
[Tailscale](reach-it-with-tailscale.md). With Tailscale, the machine it runs on
must be on your tailnet too.

## 1. Make the connection

In **Settings › Integrations**, under **Home Assistant and other apps**:

1. Press **Connect an app** and give it a name. The name shows on its
   notifications and on the tasks it adds.
2. Choose **What it may read**: Calendar, Shopping list and Tasks. It gets shared
   items only, never private ones or outside calendars.
3. Choose **What else it may do**, all off to start:
   - **Send notifications**, at most 20 an hour and 100 a day;
   - **Create tasks**, at most 50 a day, with Tasks ticked above;
   - **Know which places members are at** ([below](#which-places-members-are-at)).
4. Press **Make the token**.
5. Copy the **address** and the **token** into the other app. You won't see the
   token again. Whoever has it can do what you allowed, so keep it as you keep a
   password.

Lost it? Open the connection and press **New token**. The old one stops working
at once.

## 2. Use it from a script

Keep the token out of the script itself:

```sh
ADDRESS=https://home.example.org
read -rs TOKEN    # paste the token, then press Enter
```

**Test it.** This answers your family's name and what the connection may do:

```sh
curl -H "Authorization: Bearer $TOKEN" "$ADDRESS/api/v1/integrations/this-connection"
```

**Read:**

```sh
# Shared events between two dates
curl -H "Authorization: Bearer $TOKEN" \
  "$ADDRESS/api/v1/calendar/occurrences?from=2027-01-01&to=2027-01-07"

# The shopping lists, and the tasks still to do
curl -H "Authorization: Bearer $TOKEN" "$ADDRESS/api/v1/shopping-list/lists"
curl -H "Authorization: Bearer $TOKEN" "$ADDRESS/api/v1/tasks?view=all"
```

**Send a notification** to everyone. For chosen members, give their ids from
`/api/v1/integrations/members` instead of `null`:

```sh
curl -X POST "$ADDRESS/api/v1/integrations/notifications" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: washing-2027-01-01-18-05" \
  -d '{"title": "The washing machine finished", "memberIds": null}'
```

**Make a task:**

```sh
curl -X POST "$ADDRESS/api/v1/integrations/tasks" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: filter-2027-01" \
  -d '{"title": "Change the water filter", "dueDate": "2027-01-10"}'
```

Give each new notification or task an `Idempotency-Key` of its own. If a script
sends it again with the same key within a day, nothing is sent or made twice.

**Don't use notifications for alarms**, such as smoke or water. They follow each
member's settings and are silent in quiet hours.

## 3. Hear when something happens

Open a WebSocket to `wss://home.example.org/api/v1/events` with the same
`Authorization` header, and say what you want to hear:

```json
{ "type": "subscribe", "events": ["shopping-list.item-added", "tasks.task-done"] }
```

Each event carries ids only; read the item with the token to learn the rest. The
socket's answer to the first message has a `streamId`, and each event a
`sequence`. After a lost connection, send the last ones you had to get what you
missed:

```json
{
  "type": "subscribe",
  "events": ["shopping-list.item-added", "tasks.task-done"],
  "resume": { "streamId": "…", "sequence": 42 }
}
```

When the answer's `catchUp` is `refetch-all`, too much was missed, or the server
restarted: read everything again.

To be called instead of keeping a socket open, use
[a webhook](receive-a-webhook.md).

## Which places members are at

**Know which places members are at** tells whether each member is at each place you ticked: `at`,
`not-at` or `unknown`, never where else someone is. Three things are needed:

1. **A ticked place.** A Parent turns on **Integrations may know about this place** in the
   place's form, in the web app or the mobile app. If you had a Home before the update, it
   is ticked already.
2. **Each member's yes.** It is off to start. In Location, under **Your location**, each
   member turns on **Share with integrations**, the last option under **Who sees you**. The
   mobile app has it in the same place; in app 0.13.0 and older it is **What connections
   know**, also under Your location. For a Child
   who doesn't control their own location, a Parent chooses on the Child's page.
3. **Location turned on, and a phone that sends its position.** The yes works only while
   the member's location is **On**. While it is Paused or Off, they are `unknown` at every
   place. After a yes, open the mobile app once and allow what it asks for. The phone then
   sends for connections even while nobody sees the member. An older app does that only
   while someone sees them; otherwise they are `unknown`. A yes from before the update
   covers only those times too, until they allow more.

```sh
curl -H "Authorization: Bearer $TOKEN" "$ADDRESS/api/v1/integrations/places"
```

```json
{
  "places": [{ "id": "p1", "name": "Home", "icon": "home" }],
  "members": [{ "memberId": "m1", "places": [{ "placeId": "p1", "state": "at" }] }]
}
```

- **Go by a place's `id`,** which stays when it is renamed or moved.
- **Read it again every 5 minutes,** as no event tells of someone becoming `unknown`.
- **Live events:** `location.member-arrived-at-place` and
  `location.member-left-place`, each with a `memberId` and a `placeId`.
- **`/api/v1/integrations/home-or-away` has ended.** It answers `unknown` for everyone,
  so move a script that reads it to the address above.

**Don't lock up or set an alarm because everyone listed is out.** It covers only the
members who allow it. A guest, or someone else, may still be home.

## Check that all of it works

From a computer with [the repository and Node 24](../../README.md#develop), one
command uses the connection as Home Assistant would, and prints a line for each
thing it checked: [tools/load](../../tools/load/README.md#checking-a-connection-as-home-assistant-uses-it).

## When it doesn't work

| Answer | What it means |
|---|---|
| 401 | The token is wrong, was replaced, or the connection was ended |
| 403 `not-for-connections` | No connection may use this address of the API |
| 403 `connection-ability-needed` | Turn on what it needs under **What else it may do** |
| 429 | Over the limit. Wait as long as `Retry-After` says, in seconds |

To stop it, open the connection and end it. Its token stops working at once, and
the tasks it added stay.

## Reference

- [Home Assistant and other integration sessions](../integrations/home-assistant.md)
- [Which routes a connection may call](../integrations/api.md#which-routes-a-connection-may-call)
  and [its events](../integrations/api.md#events-for-connections)
