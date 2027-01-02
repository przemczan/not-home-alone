# Location spec

The Location module lets members share where they are: each member sees, on
one family map in the web app and the mobile app, everyone who shares with
them. This file holds the module, who sees whom and the features; the data,
the API, the maps and the Android app are in the topic files it links.

- [places.md](places.md): places, their arrive and leave alerts, search, links, Chat and Calendar.
- [reminders.md](reminders.md): a member's own reminders at a place.
- [data.md](data.md): the tables, how long history is kept, who deletes it, and backups.
- [api.md](api.md): the routes and the live-update events.
- [maps.md](maps.md): the map file, the hosted map, the map libraries and place names.
- [android.md](android.md): collecting, the location service, its modes, permissions, the offline queue and "locate now" on the phone.

> This file says what is **built today**. The one location switch of
> [0012](decisions/0012-one-location-switch.md) is **built on the server, in the web
> app and in the mobile app**. What it changes is in
> [One switch for every use](#one-switch-for-every-use).

## Goal

- **The need:** "I would like to know where my kids are", while an older
  child may not want to be tracked
  ([Idea](/work/ideas?idea=4652d79c-789a-45c0-8c3b-ae613225b214)).
- **The outcome:** members see where the kids are, and each other by choice,
  on a map in the web app and the Android app. The Android app shares in the
  background in both the `play` and the `fdroid` builds. Locations stay on the
  family's own server
  ([Geolocation Initiative](/work/initiatives/8c727aea-01c5-46c0-b4f5-b1b780f6c959)).
- **On iOS** the family map
  ([mobile app 0041](../mobile-app/decisions/0041-family-map-on-ios.md)) and
  sharing the phone's own location
  ([mobile app 0038](../mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md))
  follow the same rules. Only the way the phone collects positions differs, and
  "Locate now" can't reach an iPhone.
- **Out of scope:** sharing the location of the computer the web app runs
  on; sending a position to any third party. An admin may opt in to a hosted
  map, which then sees the areas members look at ([maps.md](maps.md#a-hosted-map)).
- What other apps do is compared in
  [research/other-apps-features.md](research/other-apps-features.md).

## The module

Location meets the [module contract](../modules/spec.md#the-module-contract):
built into every release, switched on or off by an admin for the whole
instance ([product 0012](../product/decisions/0012-later-modules.md)).

| Contract part | Location |
| --- | --- |
| Key and name | `location`, its name in the `location` translation namespace, English and Polish |
| `requires` | none ([0008](decisions/0008-first-version-and-later.md#decision)); "Send to chat" and posting a check-in to chat show only while Chat is on |
| Role defaults | edit for a Parent and for a Child ([0008](decisions/0008-first-version-and-later.md#decision)) |
| Routes | [api.md](api.md), in `packages/contracts/src/location/` |
| Live events | `location.position-changed`, `location.member-shown`, `location.member-hidden`, `location.place-changed`, `location.place-deleted` ([api.md](api.md#live-update-events)) |
| Notification types | [Notifications](#notifications) |
| Today card | `who-is-where` ([Today card](#today-card)) |
| Search | the family's places, by name ([places.md](places.md)) |
| Link target | a place ([places.md](places.md)) |
| Item action | none of its own; places take Chat's "Send to chat". "Remind me at a place" on other modules' items, private ones included ([reminders.md](reminders.md)) |
| Settings | [Settings](#settings) |
| Part switches | none ([0008](decisions/0008-first-version-and-later.md#decision)) |
| Member-removed handler | [data.md](data.md#a-removed-member) |
| Member change hooks | `memberProfilesChanged` and `permissionChanged`: the [sharing periods](data.md#tables) follow a member added and every change of a member's permission |
| Delete-data handler | [data.md](data.md#a-switched-off-module) |
| Tables | [data.md](data.md), each with `family_id` |

## Permissions

The module's permission says who shares and who looks, with the three levels
of [modules 0010](../modules/decisions/0010-permissions-and-role-defaults.md)
([0001](decisions/0001-family-map-and-who-shares.md#decision)):

- **edit:** the member shares their own location, by the rules below, sees the
  map, adds and changes places, and checks in;
- **view:** the member sees whoever shares with them, places and their own
  alerts, and never shares their own location;
- **none:** the module is hidden and nothing is shared
  ([modules 0009](../modules/decisions/0009-none-hides-the-module.md)).

A Parent sets a Child's permission, an admin anyone else's
([accounts 0012](../accounts-and-access/decisions/0012-parent-manages-child.md)).
Setting a Child's to view or none is how a Parent stops the Child's sharing.

A member's own reminders at a place ([reminders.md](reminders.md)) follow the
same levels: view for one about someone who shares with you, edit for one about
yourself.

## Who sees whom

One family map: each member sees every member who shares with them now
([0001](decisions/0001-family-map-and-who-shares.md)). The same rule decides
the map, the Today card, history, place alerts, live events and "locate now".

**A Parent** ([0001](decisions/0001-family-map-and-who-shares.md#decision)):

- chooses, per member, whom they share with; off by default, so a Parent
  shares with nobody until they choose;
- may pause until a set time, or stop; the members they shared with see
  "Paused until …" or "Not sharing";
- nobody else, Parent or admin, turns a Parent's sharing on.

**A Child without control** ("Decides about their own location" off, the
default) ([0002](decisions/0002-child-control-and-consent.md#decision)):

- shares with every Parent who has view or edit, and can't pause or stop in
  the app;
- chooses, per other Child, whether to share with them as well; off until
  chosen ([0001](decisions/0001-family-map-and-who-shares.md#decision));
- gets a one-time notice in the mobile app when their sharing starts, saying
  that they share and with whom;
- when their location goes off (location off on the phone, the permission
  revoked, or [too long without a position](#notifications)),
  the map shows it under the Child and every Parent is notified.

**A Child with control** shares like a Parent: chooses whom, may pause or
stop. Every Parent sees "Paused until …" or "Not sharing" for them, never
nothing. Their location is then private from anyone they don't share with,
Parents and admins included
([0002](decisions/0002-child-control-and-consent.md#decision),
[accounts 0012](../accounts-and-access/decisions/0012-parent-manages-child.md)).

**"Decides about their own location"** is a setting on a Child's page, for
Parents. Any Parent turns it on alone, and every other Parent is notified; any
Parent turns it off alone, and the Child and every other Parent are notified.
The app never turns it on by itself and prompts at no age
([0002](decisions/0002-child-control-and-consent.md#decision)). Turned on, the
Child goes on sharing with every Parent until they change it; turned off, the
Child shares with every Parent again.

**"Share my location for a while"** ([0008](decisions/0008-first-version-and-later.md#decision)):
a member with edit picks members with view or edit and a length (1 hour, until
a time, or until they stop). For that time those members see them as anyone
they share with: on the map, in history and in place alerts. It only adds;
it never ends a Child's sharing with Parents.

**The web app never shares,** and a session signed in as a shared device can't
switch sharing on ([android.md](android.md#the-location-service)).

## Features

The first version ([0008](decisions/0008-first-version-and-later.md#decision)):

- **The family map:** each member who shares with you, at their newest
  position, with how long ago, their battery level and their place name
  ([maps.md](maps.md#place-names)). Members who paused or stopped show their
  state, and a Child without control whose location went off shows it. A
  member whose phone stopped sending shows "Last seen …" from the newest
  position kept ([data.md](data.md#history)).
- **History:** a viewer picks a day within the family's history setting and
  sees a member's path, only from times that member shared with the viewer:
  never a pause, "Not sharing", or sharing with others only.
- **"Locate now":** a viewer asks a member's phone for a fresh position
  ([0007](decisions/0007-live-position-and-locate-now.md#decision),
  [api.md](api.md#locate-now), [android.md](android.md#locate-now)). The map
  shows "Locating…" until a newer position arrives, then "No answer yet" with
  the last time seen after 60 seconds.
- **Places with arrive and leave alerts:** [places.md](places.md).
- **Reminders at a place:** [reminders.md](reminders.md).
- **Check-ins:** a member with edit taps one check-in in the mobile app ("I've
  arrived", "I'm home"); the members they pick, with view or edit, get a
  notification with the position and its place name. Quiet hours and each
  member's switches apply. The sender may also post it to the family chat
  while Chat is on and they have edit on it, to General, in their own
  language and linked to the family place when they are at one, never with
  their position ([modules 0019](../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md)).
  Both are sent or neither. Check-ins are sent from the mobile app, as only the app
  takes positions ([0004](decisions/0004-sending-and-offline-queue.md#decision)).
  The check-in texts offered come with the
  [screen design](/tasks/8a8b518b-4d24-4fe4-b709-263c0befcbd8).

### On the phone

The mobile app's screens follow the
[UI guidelines](../mobile-app/ui-guidelines.md) and the Location section of the
[design](../mobile-app/design/new-design.html). A saved place shows its radius
only ([mobile spec](../mobile-app/spec.md)).
Smaller differences:

- While no map is set up, the status line still says whether you share.
- The pin step shows no address, as only the search knows addresses.
- Nothing is said after a place is deleted: its screen closes.
- The question before deleting history also says what backups keep.

The screens:

- **The family map** fills the screen. The panel above the dock is folded, open
  or away. Low batteries come first, then who is moving, then the newest
  position, and people at one place share a marker. Someone whose phone says it
  moves has the word "moving" in their row and chip, until the position is 2
  hours old; a phone that doesn't say, as with an older app, shows no state
  ([0010](decisions/0010-who-is-moving.md)). A marker fades once the position is as
  old as [counts as a location going off](#notifications). With more than 5 people, the chips
  "Moving" and "Low battery", each with its count, narrow the open list.
  While offline, the status line says since when. The map stays still while the
  panel moves. With the phone's location off, the status
  line says so and "Turn on Location" floats above the dock. A map whose style or
  tiles don't come within 20 seconds, or fail, says "The map didn't load", and
  "Try again" clears the saved tiles and draws it anew.
- **Your location** opens from the dots or your own dot: pause for an hour,
  until 18:00 or 08:00, or until another time; who sees you; share for a while,
  which you can end for one person and keep for the others; whom check-ins go
  to; and "What connections know"
  ([integrations](../integrations/home-assistant.md#who-chooses)), whose switch the
  pause and stop panels hold too, as it goes on. "Sharing may stop" says what to fix, and Fix opens
  the permission steps or the phone's settings.
- **A person** shows where they are and how old that is, their battery, and the
  alerts for the place they are at. The wide button is Locate now, or a message
  to someone who doesn't share.
- **A day's history** lists stays, ways between them and gaps, worked out on the
  phone from the saved positions. A stay is 5 minutes or more within 100 m or at
  one place. Silence of over 45 minutes is a gap. A stay at none of the family's
  places reads "Stopped", as history has no street names. "Delete my history" is
  in the options of your own.
- **Check in on Today** opens as a sheet of its own; on the map it opens from
  the dock.

## Places

Places with arrive and leave alerts, search, the link target and links with
Chat and Calendar are in [places.md](places.md).

## Today card

`who-is-where`, one card listing each member who shares with you, with their
place name or "near …", how long ago, and battery. Its empty state invites
the member to share. It reads `GET /api/v1/location/members`
([0008](decisions/0008-first-version-and-later.md#decision),
[modules › Today cards](../modules/spec.md#today-cards)).

In the mobile app a "Family" section takes the card's place: a face for each
member who shares with you or paused, with where they are, and "Open map",
which opens the map. A face opens the person.

## Notifications

The module's notification types, audience `members`, each with its texts in
the `location` namespace, English and Polish keys named in the build. Quiet
hours and each member's switches apply to all of them, and they reach the
phone by push ([notifications 0008](../notifications/decisions/0008-mobile-app-push.md)).

| Type | Goes to | Says | From |
| --- | --- | --- | --- |
| `arrived` | each member who chose it for that person and place, while that person shares with them | who arrived at which place | [0009](decisions/0009-places-and-alerts.md) |
| `left` | the same, for leaving | who left which place | [0009](decisions/0009-places-and-alerts.md) |
| `check-in` | the members the sender picked | who checked in, the text, and the place name or "near …"; opens the map with the sender's card open (`/location?member=<id>`) | [0008](decisions/0008-first-version-and-later.md) |
| `child-location-off` | every Parent with view or edit, for a Child without control | the Child's location went off and why, if known | [0002](decisions/0002-child-control-and-consent.md) |
| `control-handed-over` | every other Parent | which Parent let which Child decide about their own location | [0002](decisions/0002-child-control-and-consent.md) |
| `control-taken-back` | the Child and every other Parent | which Parent took the decision back | [0002](decisions/0002-child-control-and-consent.md) |
| `home-or-away` | a Child whose choice a Parent changed; whoever decides for a Child once control passes, while the choice is on; the members who chose it, but not whoever did it, when a place is ticked or unticked, or a ticked one is moved, resized or deleted; every member who chose it, when a connection gets "Know which places members are at" or a webhook one of the two place events; once, a member whose yes covers only times when someone sees them, when their location is On, nobody sees them and something asks: whether it also holds then | what changed in what connections may know; opens `/location/sharing` | [integrations 0008](../integrations/decisions/0008-places-for-connections.md) |
| `your-location` | once, each member with something to know after the upgrade to the one switch; while the module is switched off it waits for a later start | "Your location", then what stopped or waits: their reminders about themselves, integrations or both; or that those reminders work now; opens `/location/sharing` | [0012](decisions/0012-one-location-switch.md#what-the-update-does) |
| `reminder` | the member who set it, alone | the reminder's text, then who arrived or left where, never the linked item's title; opens the reminder (`/location/reminders/<id>`) | [0011](decisions/0011-reminders-at-a-place.md) |

- **2 hours without a new position** counts as a Child's location going off;
  the phone reporting location off or the permission revoked counts at once
  ([0002](decisions/0002-child-control-and-consent.md#decision)). An iPhone that
  rests sends nothing until it moves and says so with its position, so after
  such a position the wait is 24 hours
  ([mobile 0038](../mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md)).
  When a Parent takes control back, the wait counts from the Child's newest
  position. A location that is off already by then is only shown on the map.
- **`home-or-away`** keeps the name it had before
  [places for connections](../integrations/home-assistant.md#places-for-connections),
  as each member's notification settings are stored by it.
- **"Locate now" is not a notification type:** it is a push of its own,
  outside quiet hours and the switches, not in the in-app list and never
  e-mailed ([0007](decisions/0007-live-position-and-locate-now.md#decision)).

## Settings

From [0008](decisions/0008-first-version-and-later.md#decision):

- **Family, set by admins:** how long history is kept
  ([data.md](data.md#history)); the map area and the hosted map
  ([maps.md](maps.md)).
- **Member:** whom they share with, pause, "Share my location for a while",
  alerts per place and person, and default check-in recipients.
- **On a Child's page, for Parents:** "Decides about their own location", on the web
  only.
- **"Share with integrations"**, in app 0.13.0 and older "What connections know": the
  member's choice, or a Parent's for a Child without control, with a switch of its own.
  Pausing or turning location off keeps the choice, and connections are told `unknown` meanwhile
  ([the choice](../integrations/decisions/0008-places-for-connections.md#the-choice)).
  A Parent finds the Child's on the Child's page. Released in server 1.31.0 and app 0.13.0.

## One switch for every use

**Built on the server** ([api.md](api.md#with-one-location-switch),
[data.md](data.md#with-one-location-switch)) **in the web app and in the mobile app**
([0012](decisions/0012-one-location-switch.md), [design](design/one-switch.html)):

- **On, Paused or Off** decides whether the app may use the member's location at all.
  People, own reminders and integrations are chosen under it, and Paused and Off stop
  all of them. A pause ends by itself.
- **The switches of their own are gone:** "Use my location for my own reminders", and "What
  connections know", which becomes "Share with integrations" under "Who sees you".
- **On with nobody** is a normal state: nobody sees the member, and reminders work.
- **Turning on** names who will see the member and lets them choose nobody. On the phone
  it happens only at Continue on the disclosure.
- **Choosing a use** while Off, and a check-in or "Share my location for a while" while
  Off or Paused, offers to turn location on first. Only a reminder is saved before the
  offer.
- **A new member starts Off.** A Child without control has no switch, as today.
- **On the web** the Sharing tab is called "Your location", as the screen in the app is.
  While location is Off, its
  switch shows only On and Off
  ([why](decisions/0012-one-location-switch.md#turning-on)).

What each state allows is in
[0012's table](decisions/0012-one-location-switch.md#what-each-state-allows), and what
happens to today's settings in [What the update does](decisions/0012-one-location-switch.md#what-the-update-does).

## Later and never

**Later**, each needing its own decision first
([0008](decisions/0008-first-version-and-later.md#decision)): a "Not there in
time" alert; a low-battery alert; SOS to the family; precision levels; crash
detection and emergency dispatch; an emergency request that overrides a pause
or privacy (needs 0001 and 0002 changed first); a member choosing how often
their phone sends; "Share my location for a while" sent as a chat message;
and each member seeing who gets alerts about them ([0009](decisions/0009-places-and-alerts.md)).

**Never:** driving reports and speed alerts; public links for people outside
the family.
