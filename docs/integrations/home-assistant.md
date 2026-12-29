# Home Assistant and other integration sessions

What a connection an admin makes may read and do, how it learns that something
happened, and who is home. The integration installed in Home Assistant lives in
its own repository; this is the server's side. The sources are in
[research/home-assistant.md](research/home-assistant.md).

## Making one

- An admin gives it a name, such as "Home Assistant", and picks what it may
  reach. Its **token** is shown once, stored hashed, and has no end date.
  **New token** replaces it and keeps the connection.
- It uses the REST API and `/api/v1/events` with
  `Authorization: Bearer <token>`. An ended token answers 401, and its open
  sockets close, so Home Assistant asks for a new one.
- `GET /api/v1/integrations/this-connection` is the connection test: it answers
  a stable id for the family (`familyId`, the same after a restore or a new
  address), the family name, the server's version, and what the connection may
  reach.

## What it may reach

- **Per module: view or none**, for Calendar, Shopping list and Tasks, by
  default view. The other modules aren't offered. It never has edit.
- **Three abilities, each off until an admin turns it on:**
  - **Send notifications** to chosen members;
  - **Create tasks**, which also needs view on Tasks;
  - **Know who is home**, for members who chose to share it.
- It sees **shared items only**, and no outside calendars, as their links and
  text belong to the member who added them.
- A route lets a connection in only when the route table says so
  ([list](api.md#which-routes-a-connection-may-call)); every other route
  refuses it.

## Sending a notification

- A title of up to 100 characters, a text of up to 500, and the members, or
  everyone. It shows the connection's name: "Home Assistant: The washing
  machine finished".
- It is a notification type of its own, **"Messages from connections"**, so each
  member switches its channels, and quiet hours hold: at night nothing is
  pushed, and nothing is sent later. It is therefore not for alarms, and the
  screen says so.
- **Limits:** 20 an hour and 100 a day per connection, whoever they go to. Past
  that it answers 429 with `Retry-After`.
- A member who isn't in the family refuses the whole request, and nothing is
  sent.

## Creating a task

- A shared task with a title, description, category, priority, someone or
  "anyone", and a due date and time. Never private, repeating or with points.
- It has **no member as its owner**. It shows "Added by Home Assistant", and the
  notification to whoever it is given to names Home Assistant.
- Any member with edit changes it as any shared task. A Parent or an admin
  deletes it, as it has no owner to.
- **Limit:** 50 a day per connection.
- Both this and a notification take an `Idempotency-Key`, so a repeat within a
  day does nothing and gets the first answer, even past the limit.
- **The limits are counted in memory**, so a restart of the server starts them
  again. A refused request counts towards none.
- If a member later makes such a task repeat, the series is theirs, and its
  copies stay the connection's.

## Home or away

> **Built, and about to be replaced.** From the release with
> [places for connections](#places-for-connections), all of this section ends.

A connection with **Know who is home** gets, for each member who chose to share
it, `home`, `away` or `unknown`, and nothing else: no position, place name,
time or reason.

**Which place is Home.** A Parent marks one of the family's
[places](../location/places.md) as Home, at most one at a time; the first place
with the home icon is suggested. Icons alone never count. Without one, everyone
is `unknown`. Members who share are told when Home is moved or changed, since
it changes what is known about them.

**The state** comes from the same check as
[arrive and leave alerts](../location/places.md):

- `home` while the member's newest position is inside Home, `away` while it is
  outside.
- `unknown` when their newest position is more than 2 hours old, or 24 hours
  for [an iPhone at rest](../location/spec.md#notifications), they paused
  or stopped sharing, their location is off, or Location is switched off. Also
  when it is too inaccurate to tell that they are outside, as with a phone that
  gives its approximate location only.
- **No event tells of `unknown`, or of a changed choice.** So that an old state
  doesn't stay on show, an integration also reads the answer again every
  5 minutes.
- It uses positions the phone sends because the member shares with someone in
  the family. Choosing it doesn't start sending, so a member who shares with
  nobody stays `unknown`, and the choice says so.

### Who chooses

- Each member has the choice **"Connections may know when I'm home"**, off to
  start. It covers every connection with the ability and every webhook with the
  events, and names those there are now. When one is added later, members who
  said yes are told.
- For a **Child without control** of their own location
  ([location 0002](../location/decisions/0002-child-control-and-consent.md)), a
  Parent chooses. The Child sees the choice and is told when it changes. A
  Child **with control** chooses alone. When control passes either way the
  choice stays as it was, and while it is on, whoever decides now is told.
- Turning it off works at once: the member is gone from the answer, and no
  event says so.
- A member who hasn't chosen it is never in the answer, by name or as a count.

### Everyone is out

- It is about **the members who share it** and is named so on screen: "Everyone
  who shares it is out".
- It is true when at least one member shares it and every one of them is
  `away`. One `unknown` makes it not true, as they may be home.
- Its event is sent only when someone leaving makes it true, never because
  someone changed their choice, paused or became unknown.
- Someone who doesn't share may still be home. The screen and the guide say not
  to lock up or set an alarm on this alone.

## Places for connections

**Decided, not built.** [Decision 0008](decisions/0008-places-for-connections.md)
holds the contract and every rule. In short:

- A Parent ticks any number of places. For each member who chose it, a connection
  reads `at`, `not-at` or `unknown` for each ticked place, and never a position.
- **The choice** also works for a member who shares with nobody: their phone then
  sends for connections alone, and no family member sees it. A yes given to home
  or away covers only what the member shares, until they allow more. Who chooses
  for a Child stays [as it is](#who-chooses).
- **Two events,** arriving at and leaving a ticked place, replace the four home or
  away ones.
- **"Everyone is out" and "First one home"** leave the server. The integration
  works them out for the place picked in Home Assistant as home
  ([how](decisions/0008-places-for-connections.md#everyone-out-and-first-one-home-user)).
- **An integration not updated yet** shows members as unknown, never away
  ([what else ends](decisions/0008-places-for-connections.md#how-home-or-away-ends-user)).

## Events

Events carry ids only ([architecture 0018](../architecture/decisions/0018-webhooks-and-home-assistant-later.md)).
The receiver reads the item with its own token, at the path in
[api.md](api.md#events-for-connections). An item deleted or made
unreachable since answers 404.

- An integration session gets the socket's events for the modules it may view,
  when they are for **everyone with view**. One addressed to chosen members,
  as a private item's is, never reaches it.
- After a gap it reconnects as any client does, or is told to refetch
  ([live-updates](../live-updates/spec.md#transport-and-events)).
- **New events**, since the ones there are don't say what happened:
  `tasks.task-waiting-for-approval`, `tasks.task-approved`,
  `tasks.task-sent-back`, and for home or away `location.member-got-home`,
  `location.member-left-home`, `location.everyone-out` and
  `location.someone-home`, the first one back.
- A got-home or left-home event is sent only for a position at most 30 minutes
  old. An older one changes the state silently, so a phone that was offline
  doesn't open a door hours late. That holds for all four home or away events,
  and for the ones missed before a reconnect too. The two events that
  [replace them](#places-for-connections) keep the 30 minutes.
- "An event starts" has no event of ours: Home Assistant's calendar has that
  trigger itself.
