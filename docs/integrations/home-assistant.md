# Home Assistant and other integration sessions

What a connection an admin makes may read and do, how it learns that something
happened, and which places members are at. The integration installed in Home Assistant lives in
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
  - **Know which places members are at**: which [ticked places](#places-for-connections) members
    are at, for those who chose it.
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

## Places for connections

> **Released** in server 1.31.0 and app 0.13.0 on 2026-12-29.
> What [one location switch](#with-one-location-switch) changes is built on the server and in the web app, not yet in the mobile app.

A connection with **Know which places members are at** reads, at `GET /api/v1/integrations/places`,
whether each member who chose it is at each place a Parent ticked: `at`, `not-at`
or `unknown`. It gets nothing else: no position, time or reason, and nothing of a
place that isn't ticked. [Decision 0008](decisions/0008-places-for-connections.md)
holds the contract and every rule.

- **The tick:** a Parent ticks any number of the family's
  [places](../location/places.md). The members who chose it are told when a ticked
  place is added, moved, unticked or deleted, since it changes what is known about
  them.
- **Every place is `unknown`** when the newest position is more than 2 hours old, or
  24 hours for [an iPhone at rest](../location/spec.md#notifications), when the
  phone's location is off, when they don't share and didn't allow it without
  sharing, or when Location is switched off. The member reads why; a connection
  never does.
- **One place is `unknown`** when the position is too inaccurate for that place, as
  with a phone that gives its approximate location only.
- **No event tells of `unknown`, a changed choice or a tick.** So that an old state
  doesn't stay on show, an integration also reads the answer again every 5 minutes.

### Who chooses

- Each member has one choice, off to start. It covers every connection with the
  ability, every webhook with the events and every ticked place, and names the
  connections there are now. When one is added later, members who said yes are told.
- **A member's own yes** also covers sending without sharing: their phone then sends
  for connections alone, and no family member sees it
  ([when](decisions/0008-places-for-connections.md#when-the-phone-sends-for-it)). An app
  from before this sends only while they share.
- **A yes given to home or away** covers only what the member shares, until they
  allow more.
- For a **Child without control** of their own location
  ([location 0002](../location/decisions/0002-child-control-and-consent.md)), a
  Parent chooses, and that yes covers only what the Child shares. The Child sees the
  choice and is told when it changes. A Child **with control** chooses alone. When
  control passes either way the choice stays as it was, and while it is on, whoever
  decides now is told. Taking control back ends the Child's own yes to sending
  without sharing.
- Turning it off works at once: the member is gone from the answer, and no
  event says so. A session signed in as a shared device can only turn it off.
- A member who hasn't chosen it is never in the answer, by name or as a count.

### With one location switch

**Built on the server and in the web app**, not yet in the mobile app
([location 0012](../location/decisions/0012-one-location-switch.md#integrations)). From the
release with it:

- The member's choice is "Share with integrations", under "Who sees you". It works only while
  their location is On. An older yes that covered only times of sharing still works only while
  someone sees them.
- **A paused or off member stays listed, `unknown` at every place,** never `not-at`. So
  "Everyone is out" can't come true until they are back, or turn the choice off and leave the
  list. The panels for pausing and turning off say so.
- **No event or webhook call** tells of a pause, of Off or of turning on. The first position
  after them only records where the member is.
- **An automation on a member's tracker changing to home** also starts when it was unknown
  before, so after each pause at home. The integration's guide has to say so.

### Everyone is out and first one home

- The server tells neither. The integration works them out for the place picked in
  Home Assistant as home
  ([how](decisions/0008-places-for-connections.md#everyone-out-and-first-one-home-user)).
- They cover only the members who chose it. Someone else may still be home, so
  neither is enough to lock up or set an alarm on.

## Home or away

Ended, and replaced by [places for connections](#places-for-connections). It told
connections `home`, `away` or `unknown` for one place marked as Home.

- `GET /api/v1/integrations/home-or-away` still answers, for at least 12 months:
  every member who chose it is `unknown` and `everyoneOut` is false. So an
  integration not updated yet shows members as unknown, never away.
- Its four events are never sent
  ([what else ended](decisions/0008-places-for-connections.md#how-home-or-away-ends-user)).
- The place that was Home is the first ticked one.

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
  `tasks.task-sent-back`, and for the ticked places
  `location.member-arrived-at-place` and `location.member-left-place`.
- **Arriving at and leaving a place** is told only for a position at most 30 minutes
  old. An older one changes the state silently, so a phone that was offline
  doesn't open a door hours late. That holds for the ones missed before a reconnect
  too, which are also dropped once the member turns the choice off or the place is
  unticked.
- **The first position after sending starts** tells of nothing: it only records where
  the member is. Two limits as built:
  - an arrival after more than 2 hours of silence is still told;
  - if that first position is too inaccurate to place the member, the next precise
    one can tell of an arrival though they were already there.
- "An event starts" has no event of ours: Home Assistant's calendar has that
  trigger itself.
