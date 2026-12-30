# 0011: A member's own reminders at a place, with a consent of their own

A member sets a reminder that comes when they, or someone who shares with
them, arrive at or leave a place. For reminders about themselves, a member who
shares with nobody can let the app use their location for that only: the phone
sends positions to the family's server, and nobody else ever sees them.

- **Status:** agreed, 2026-12-25, with the user and the CTO, in
  [Reminders tied to a place or a person, designed first](/tasks/86cac1df-2e56-4d9f-bcf3-1d1a59458f17).
  The user approved the [design](../design/reminders.html), its points to decide
  included. **Built** on the server, in the web app and in
  the Android app. Amended by
  [integrations 0008](../../integrations/decisions/0008-places-for-connections.md#the-own-track),
  2026-12-29: connections become a second reader of the own track, by a
  consent of their own. No family member ever sees it, as here.
  Partly replaced by [0012](0012-one-location-switch.md), 2026-12-30, which is
  built on the server and in the web app, not yet in the mobile app ([what it replaces](#what-0012-replaces)).

## What 0012 replaces

From the release with [0012](0012-one-location-switch.md). Until then all of this
decision holds as built.

| Here | With 0012 |
| --- | --- |
| "A consent beside sharing": the switch "Use my location for my own reminders" | Gone. Setting a reminder about yourself is enough while location is On |
| Pausing or stopping sharing doesn't stop own reminders | Paused and Off stop them, and the panels say how many |
| "Two separate tracks": when the own track is cleared | Also at once when location is paused or turned off, and when no reminder about yourself is set any more |
| "For the build", Android: when the service runs, and the offer "For your own reminders" | It runs only while location is On. The offer is "Turn on location" |
| Rejected: "Share with nobody" as a kind of sharing | On with nobody is a normal state. A pause does stop own reminders, as the user wants |

The rest stays: what a reminder is, who it can be about, the two tracks that never
mix, when it comes, and its notification.

## Context

- Members can already be told when someone arrives at or leaves a place
  ([0009](0009-places-and-alerts.md)). A reminder adds something to do to such
  a moment: "Buy batteries" at the shop, "Give Jan the letter" when Jan gets
  home.
- The server checks places from the positions phones send, and the phone runs
  no geofencing ([0003](0003-android-collection.md#decision)).
- A Parent shares with nobody by default
  ([0001](0001-family-map-and-who-shares.md)), and the phone then sends
  nothing, so a reminder about themselves could never come.
- Positions arrive late: still mode takes one every 15 minutes, and an offline
  phone queues them ([0004](0004-sending-and-offline-queue.md)).
- Tasks sets no reminder per task
  ([tasks 0006](../../tasks/decisions/0006-reminders.md)). That stays, as this
  reminder isn't part of a task.

## Decision

**What a reminder is.**

- A small item of its own in Location: a short text, a person, arriving or
  leaving, a place, and once or every time. Once is the default.
- The place is one saved place, or any saved place with the same icon, such as
  any shopping place.
- A member sets reminders only for themselves, and only they see them.
- It may link to a task, a shopping list or another item. The link is added
  only from that item, with "Remind me at a place" in its menu.
  The reminder's form has no picker. A shopping link names the list, not a
  product. Private items can be linked, except private notes, whose links never
  open, even for their owner
  ([modules 0017](../../modules/decisions/0017-links-as-built.md)).

**Who it can be about.**

- **Yourself:** needs edit, as sending positions does.
- **Someone who shares with you:** view is enough, as for alerts. It works only
  while that person shares with you at the moment it would come.
- The person isn't told that a reminder about them exists. That
  matches 0009, where nobody sees who gets alerts about them.
- While someone paused or stopped, the reminder uses the words the map already
  shows that member, or "Not sharing with you now" where the map shows nothing,
  as place alerts do. It never says more: not since when, nor where they were.

**A consent beside sharing.**

- "Use my location for my own reminders" is a switch of its own, off until the
  member turns it on. Who sees a member is still worked out only from sharing.
- **Pausing or stopping sharing doesn't stop the phone sending for your own
  reminders**. The pause and stop screens say so and hold the
  switch. The phone's ongoing notification then says "Used for your own
  reminders. Nobody else sees it.", never "Sharing your location".
- The phone sends for this only while the switch is on and at least one
  reminder about the member is set.
- While the member shares, a reminder about them uses the positions sent
  anyway, so it works without the switch.
- A Child without control always shares, so has no switch.
- It can't be switched on in a session signed in as a shared device, which
  never sends positions.

**Two separate tracks.**

- A reminder about yourself reads only your own reminder track. A reminder
  about someone else reads only what they share with you.
- The own track keeps the newest position and the places the member is inside,
  with no history. It is never shown to anyone and never reaches another
  member's reminder, alert, map, history, "locate now" or live event.
- Which track a position belongs to is decided by when it was taken, from
  `location_sharing_periods`, not by the state when it was uploaded. A position
  taken in a pause and uploaded after it is never shared.
- Turning the switch off, "Delete my history", removing the member and deleting
  the module's data all clear the own track. Backups keep the one newest
  position until newer backups replace them, and the offer says so.

**When it comes.**

- The server detects the arrival or the leave, and a one-time reminder is
  marked used in the same transaction, so it can't come twice.
- It comes on a position at most 30 minutes old that is still inside the place,
  or for leaving still away from it. 30 minutes is a starting value, tuned with
  the [modes](../android.md#modes).
- The age is that of the member's newest position, not of the arrival. An
  arrival noticed late is remembered as not yet told, comes with the first
  position that is recent enough and still inside, and is dropped if the member
  left first.
- A short stop noticed only after leaving doesn't fire, and the reminder stays
  set. The form says so.
- Set while already at the place, it comes on the next arrival. A place added,
  moved or resized makes nothing fire.
- **Already there:** an arrival counts only if it was taken after the reminder
  was set, and the position before it was taken after that too, or at most 30
  minutes before the reminder was set. This stops an old track, or the first position
  after a gap, from firing for someone who was there all along. A track's first
  position only records where the member is. The same holds for leaving.
- About someone else, both of these positions must be from time that person
  shared with the owner.
- A deleted place leaves the reminder in the list, not working, with "Choose
  another place".

**The notification.**

- A type of its own, so the member's switches and quiet hours apply. In quiet
  hours it isn't pushed and isn't sent later
  ([notifications 0003](../../notifications/decisions/0003-quiet-hours-and-settings.md)).
  It stays in the in-app list, and the reminder's row says that it came, and
  when.
- It holds the reminder's text and who arrived or left where, never the linked
  item's title. That is looked up when the item is opened.

## Reasons

- A small item of its own keeps Tasks and Shopping list as they are, and no
  module comes to need Location.
- A separate consent lets a Parent be reminded without being seen. Mixing it
  into sharing would make "Not sharing" mean two things.
- Two tracks make "nobody else sees it" true by construction: no query for the
  map or for alerts can reach the own track.
- The time limit and "still there" keep a late position from reminding someone
  to buy batteries when they are already home.
- Sending only while a reminder needs it saves battery, and gives an honest
  reason for the ongoing notification.

## Alternatives rejected

- **A reminder on the task or the list itself:** it would change tasks 0006 and
  make two modules know about places.
- **Reminders for other members,** such as a Parent for a Child: not chosen by
  the user for now.
- **"Share with nobody" as a kind of sharing:** a pause would stop your own
  reminders, and every rule about who sees whom would need an exception.
- **Keeping own positions in `location_latest` or `location_place_presence`:**
  a position from a pause would show on the map as soon as sharing is back, and
  the arrive alerts others get would change.
- **Geofencing on the phone:** two ways to detect one arrival, and the `fdroid`
  build has no Play services ([0003](0003-android-collection.md)).
- **Firing on any late arrival:** it would remind people about places they left
  long ago.
- **Sending after quiet hours:** by then the member has often left.
- **A picker of items in the form:** Location would have to list other modules'
  items. The item's own menu needs no such knowledge.

## For the build

The web and Android Tasks followed the server's.

**Server,** built ([api.md](../api.md#routes), [data.md](../data.md#tables)):

- Tables of their own for reminders, for the own track's newest position and
  for the places it is inside. Never write own positions to `location_latest`,
  `location_positions` or `location_place_presence`.
- An upload sorts each position by `recordedAt`: shared then, consented for own
  reminders then, both, or neither, which is refused as `not-sharing` as today.
- The own track's place check is fed by every accepted position of the member,
  shared or not.
- `PlacePresence` reports every arrival and leave, and alerts and reminders
  each pick whom to tell. Today it drops those without an alert recipient.
- An upload holds at most 100 positions, so an earlier request may record the
  arrival and a later one fire it. The "not yet told" state must be stored.
- Leave `sharing` in the upload's answer as it is and add a separate field for
  own reminders, so an older app still stops on `off`.
- The removed-member handler deletes the member's reminders and those about
  them. The delete-data handler covers the new tables.

**Item actions**

- The slot gains a way to say that its action takes private items
  ([modules 0018](../../modules/decisions/0018-item-actions-through-the-shell.md),
  [mobile-app 0025](../../mobile-app/decisions/0025-item-actions-through-the-shell.md)).
  "Send to chat" doesn't set it.

**Android,** built ([android.md](../android.md#own-reminders)):

- The service runs while the member shares, or while the switch is on and a
  reminder about them is set. A pause or stop no longer always stops it, and
  the queued positions from before a stop still go unsent as shared ones.
- A reminder added on the web reaches the phone when the app next opens, as
  nothing tells the member's own phone today. The web says so.
- The ongoing notification's text follows what the positions are used for.
- **Google Play:** the texts of the declarations, the disclosure screen and the
  store listing name own reminders. The user submits the declarations, with the
  video, before a release that has this
  ([play-submission.md](../play-submission.md#declarations-you)).
  The offer opens with the disclosure, before Android's first prompt.
