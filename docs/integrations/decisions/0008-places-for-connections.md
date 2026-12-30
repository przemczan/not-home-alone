# 0008: Connections learn which ticked places a member is at

A Parent ticks the places connections may know about. For each member who chose
it, a connection learns whether they are at each of those places, or that it
isn't known. The choice makes the member's phone send for it even when they
share with nobody.

- **Status:** accepted, 2026-12-29, in [Places for connections: rules, contract and screens](/tasks/b5c4d3dd-b929-4ea5-bca8-81ec1e870cb9), with its [design](../design/places-for-connections.html). **Built on the server, in the web app and in the mobile app,** and released in server 1.31.0 and app 0.13.0 on 2026-12-29 ([versions](#how-home-or-away-ends-user)), in place of [0005](0005-home-or-away.md). As built, the news after the upgrade goes out at the server's first start: admins get `connections-need-update`, when a connection may know who is home, and `webhooks-to-set-up-again`, naming those webhooks, and members who said yes before and don't share are asked once. While Location is switched off, members are asked at a later start. The points marked "user" were decided by the user on 2026-12-28. The CTO approved the others in the user's place (Auto mode), and the user can still change the ten choices among them ([list](../spec.md#product-choices)). Partly replaced by [location 0012](../../location/decisions/0012-one-location-switch.md), 2026-12-30, which is built on the server and not yet in the web app and the mobile app.

## What location 0012 replaces

[Location 0012](../../location/decisions/0012-one-location-switch.md) is built on the
server, so its rules below hold there already. The two rows about screens wait for the web
app and the mobile app, which still show those of this decision.

| Here | With 0012 |
| --- | --- |
| [The choice](#the-choice): a yes given now covers sending without sharing, also in a pause or a stop | It covers all the time that location is On. Paused and Off stop it, and connections are told `unknown` |
| The switch in the pause and stop screens | Gone. The panels say that integrations are told "unknown" |
| "What connections know" as a section of its own, with an offer before it | "Share with integrations", the last option under "Who sees you" |
| A yes from before covers only times of sharing | The same, now said as: location is On and at least one person sees the member. The member is asked once, when nobody sees them for the first time. The mark of whom the update to 1.31.0 asked wasn't kept, so some are asked again |
| `withoutSharing` | `whileNobodySees`. The old field stays beside it, with the same value, for older apps |
| `unknownBecause: "not-sharing"` | The same code, for Paused, Off, or On with nobody and an older yes |
| [When the phone sends for it](#when-the-phone-sends-for-it), point 1 | Location is On, and the member's yes covers it |
| [The own track](#the-own-track): when its part for connections is cleared | Also at once when location is paused or turned off |

The rest stays: what a connection reads, the events, how home or away ended, the tick
on a place, and who chooses for a Child without control.

## Context

- 0005 knows one Home, and only for members who share with someone. A Parent
  shares with nobody by default, so most Parents are `unknown`.
- [Location 0011](../../location/decisions/0011-reminders-at-a-place.md) has
  since built a way to send for one purpose that no family member sees.
- Home or away shipped in server 1.29.0 and app 0.11.0 on 2026-12-28. The Home
  Assistant integration 1.0.0 reads it.

## Decision

### What a connection reads

`GET /api/v1/integrations/places`, with the ability `knowWhoIsHome`:

```json
{
  "places": [
    { "id": "p1", "name": "Home", "icon": "home" },
    { "id": "p2", "name": "School", "icon": "school" }
  ],
  "members": [
    {
      "memberId": "m1",
      "places": [
        { "placeId": "p1", "state": "not-at" },
        { "placeId": "p2", "state": "at" }
      ]
    },
    {
      "memberId": "m2",
      "places": [
        { "placeId": "p1", "state": "unknown" },
        { "placeId": "p2", "state": "unknown" }
      ]
    }
  ]
}
```

- `places` holds the ticked places only. A place that isn't ticked is never
  named, counted or hinted at. `icon` is the place's own icon and means nothing.
- `members` holds only those who chose it. Each has every ticked place, with
  `at`, `not-at` or `unknown`. Nothing is left out or null, so not knowing can't
  be taken for "not there".
- Places can overlap, so several can be `at`. A position too inaccurate for one
  place makes only that place `unknown`.
- A position counts for 2 hours, or 24 for an iPhone at rest, as today.
- With Location switched off, places and members stay listed, all `unknown`.
- A place keeps its `id` when it is renamed, moved or resized.
- Never a position, a time, a reason, or how many members didn't choose it.
- The answer is 403 without the ability. A 404 only ever means an older server.

### Events

| Event type | Data | Sent when |
| --- | --- | --- |
| `location.member-arrived-at-place` | `memberId`, `placeId` | They arrive at a ticked place |
| `location.member-left-place` | `memberId`, `placeId` | They leave one |

- Both read `/api/v1/integrations/places`. One event per place, leaving before
  arriving when one position does both.
- **Only a position causes one,** at most 30 minutes old. An older one changes the
  state silently.
- **None comes from** a changed choice, a ticked, moved or resized place, a pause,
  a member becoming unknown, or a new connection. The first position after
  sending starts, for whatever reason, only records where they are.
- **One still waiting, or missed before a reconnect, is dropped** once the member
  turns the choice off or the place is unticked.
- Webhooks offer both, as "Someone arrives at a place" and "Someone leaves a
  place" (`someone-arrives-at-a-place`, `someone-leaves-a-place`), and give up on
  one after 10 minutes, as today.
- An integration also reads the answer again every 5 minutes, as no event tells
  of `unknown`, a choice or a tick.

### Everyone out and first one home (user)

They leave the server. The integration works them out for the place the user picks
as home, by its `id`, never its name:

- **Everyone is out:** at least one member is listed and all are `not-at` there.
  One `unknown` makes it not true. Its event follows a member leaving that place.
- **First one home:** a member arrives there, and just before that every listed
  member was `not-at`, the arriving one too. If anyone was `unknown`, it isn't sent.
- When the picked place is no longer in `places`, everything about home is
  unknown until the user picks again.

**Which state the two events are judged on.** The integration gathers events for a
moment, then reads the answer once, so that answer may already hold what the
events tell. Therefore:

- It keeps the last state of each member for the picked place, and applies the
  events to it one by one, in the order they came. Each is judged on the state
  just before it. Only then does it take over the new answer.
- What the new answer lists as `unknown`, or lists for the first time, counts as
  `unknown` for this. A member gone from it isn't counted.
- **The 5-minute read may show an arrival before its event is handled.** So a
  regular answer that changes a state also waits that moment. An event that comes
  is judged on the state from before the read. If none comes, the change was
  silent, and the answer is taken over with no event.
- An answer asked for before the newest event came is never taken over: the read
  after the event is. Otherwise an old `not-at` would send "First one home" twice.
- With no last state, as after a start, or with one no answer has confirmed for
  10 minutes, everyone counts as `unknown`: neither event is sent until there is
  a new answer. Arriving and leaving are still told.
- What is shown, such as "Everyone out", always follows the newest answer taken over.
- A very short stop at home can therefore send "First one home" and then "Everyone
  is out". Server 1.29.0 sends neither when one upload holds both.

### How home or away ends (user)

It is replaced at once, not kept beside the new answer. This is **a deliberate
exception** to the 12 months of
[architecture 0013](../../architecture/decisions/0013-api-version-lifetime.md),
as the feature was days old. It is no precedent for a later one.

| Old part | From the release with this |
| --- | --- |
| `GET /integrations/home-or-away` | 200, every member who chose it `unknown`, `everyoneOut` false. Always this, for at least 12 months, also with Location switched off |
| The four home events, live | Never sent. A connection may still subscribe to them, as to any type the server doesn't know |
| Their three choices for a webhook | A new or changed webhook can't choose them: they are refused as any unknown choice is. The audit log still shows them in old entries |
| `abilities.knowWhoIsHome` | Keeps its key for good. Only its words on screen change |
| `/location/home-or-away/me` and `/:memberId` | 404 |
| `PUT`, `DELETE /location/places/:placeId/home`, `isHome` | 404, and the field is gone |

What each side then does, checked in its code:

- **Integration 1.0.0** shows members as unknown and "Everyone out" as off. It
  keeps its entities, and its home events never fire. Other answers do harm: a
  404 makes the entities unavailable, an empty list or a 403 deletes them,
  and a missing `everyoneOut` or a renamed ability breaks the reading.
- **App 0.11.0** hides the whole choice on a 404, and the map and the places
  work as before. An answer kept for it would ask a member about "home" and tell
  connections about School. Until the app is updated, the choice is on the web.
- **Webhooks** on the home events stay and get none of them. The upgrade takes the
  old choices off, drops those events still waiting, and marks the webhook "Set
  up again" until an admin saves its events or says it is fine. Such a webhook may
  have no events left, so the answer allows an empty list, but saving one needs at
  least one event. Its name or address can be changed without choosing events.
  The mark is `setUpAgain` in a webhook's answer. A `PATCH` with `events`, or with
  `{ "setUpAgain": false }`, takes it off.

After the upgrade admins are told once, only of what applies: to update the integration
if an app may know who is home, and which webhooks to set up again.

| Side | Needs |
| --- | --- |
| Integration 1.0.0 | Server 1.29.0. Shows unknown from the release with this |
| Integration with places | Server 1.29.0. On a 404 it uses home or away as before |
| App with this | The server release with this. On an older one it hides the choice |

The release with this is **server 1.31.0 and app 0.13.0**, published on 2026-12-29. It was
expected to be 1.30.0 and 0.12.0. Checked on 2026-12-30: the tag
`web-1.31.0_mobile-0.13.0` contains its commits, and `web-1.30.0_mobile-0.12.0` doesn't.
The Home Assistant integration's texts still name 1.30.0 as the oldest server with places.

### What the release notes say

The user wants the release notes to name what to do. The release script takes only
the subjects of commits, so whoever releases adds the text below by hand. **No commit
is marked as a breaking change:** that would make the release 2.0.0, which the
Compose file's `:1` never pulls
([installation 0018](../../installation/decisions/0018-container-image-on-ghcr.md)).

```markdown
**Connections now learn about family places, not only home.** Home or away has
ended, so do this after the update:

- **Home Assistant:** update the NotHomeAlone integration, then pick which place is
  your home. Until then it shows everyone as unknown, never away, and its home
  events don't start automations.
- **Webhooks:** set up again each one that was told when someone gets home or
  leaves, when everyone is out, or when the first one is back. Those events have
  ended. Settings › Integrations marks these webhooks "Set up again". Choose
  "Someone arrives at a place" or "Someone leaves a place", then change the other
  side: each call now names a member and a place.
- **"Everyone is out" and "First one home"** now come only from Home Assistant.
- **The mobile app:** update it to change what connections know in the app. Until
  then, use the web app.

The place that was Home is ticked for connections already. They learn about
another place only once a Parent ticks it.
```

### The tick on a place

- A Parent ticks any number of places, in the place's form. Members who chose it
  are told when a ticked place is added, moved, resized, unticked or deleted.
- API: `connectionsMayKnow` on a place, set with `PUT` and `DELETE
  /api/v1/location/places/:placeId/connections`, Parents only.
- **Upgrade:** today's Home becomes the only ticked place, and nobody is told, as
  nothing changes. With no Home, nothing is ticked.

### The choice

Partly replaced: Paused and Off now stop every yes
([what location 0012 replaces](#what-location-0012-replaces)).

- One per member for all connections and webhooks, off to start. A Parent makes it
  for a Child without control of their location, as in 0005.
- Members who said yes are told when a connection gets the ability or a webhook gets
  one of the two events, as today. It may start their phone.
- **A yes given now** also covers sending without sharing: the offer says so before
  the button. Pausing or stopping sharing doesn't stop it, and those screens say
  so and hold the switch (user).
- **A yes from before** covers only positions sent while sharing, as it did. The
  member is asked, and until they allow it, they are unknown while they pause or
  don't share. Those who don't share when the server is upgraded are asked once, by
  a notification that opens the offer. The others see it in the choice and when they
  pause or stop. "Not now" leaves it so, and the choice keeps offering it.
- **A Parent's yes for a Child** never covers it either. A Child without control
  always shares. When they get control, the yes stays for what they share, and
  they are asked before their phone sends without sharing.
- It can't be turned on in a session signed in as a shared device, only off.

`GET`, `PUT /api/v1/location/connections/me` and `/:memberId`. The body is
`{ "mayKnow": true }`, and a member's own yes also sets `withoutSharing`. The answer:

```json
{
  "mayKnow": true,
  "withoutSharing": true,
  "decidedBy": "member",
  "connections": [{ "id": "c1", "name": "Home Assistant" }],
  "places": [{ "id": "p1", "name": "Home", "icon": "home" }],
  "told": [{ "placeId": "p1", "state": "at" }],
  "unknownBecause": null
}
```

- `told` is what connections are told now, and null while the choice is off. With no
  `connections`, nothing asks, and the screens say that instead of a reason.
- `unknownBecause` says why every place is `unknown`, the first of these that applies.
  When it is null and a place is `unknown`, the position isn't precise enough for that
  place. Connections never get it.

| `unknownBecause` | When |
| --- | --- |
| `no-place-ticked` | No place is ticked |
| `view-only` | Their permission on Location doesn't let them send |
| `not-sharing` | They pause or don't share, and `withoutSharing` is false |
| `no-app`, `app-too-old`, `waiting-for-phone` | They don't share, and no phone of theirs has the app, can send for this, or has started to |
| `location-off` | Location is off on the phone, or not allowed |
| `no-recent-position` | The newest position is too old, or there is none |

### When the phone sends for it

Only while location is On ([location 0012](#what-location-0012-replaces)) and all three
are true:

1. the member's yes covers times when nobody sees them;
2. at least one place is ticked;
3. something asks: a connection with the ability, or a webhook that is on and has
   one of the two events.

- Starting reaches the phone when the app next opens, as for own reminders.
  Stopping reaches it with its next upload.
- `PUT /api/v1/location/sending/phone` takes `{ "canSendFor": ["own-reminders",
  "connections"] }` and answers `{ "sendFor": [...] }`. An upload answers `sendFor`
  too. An app ignores a purpose it doesn't know, and on a 404 uses
  `/location/reminders/phone`.
- `sendForOwnReminders` stays and never becomes true for connections: app 0.11.0
  would send and tell the member it is for reminders.

### The own track

The rule in [data.md](../../location/data.md#tables) becomes:

> Two things may read the own track: the member's own reminders, and what
> connections are told, each only for positions taken while the member allowed that
> use. No family member ever sees it, a Parent or an admin included.

- A position is used only for what was allowed **when it was taken**: sharing, own
  reminders or connections. One sent only for reminders never reaches a
  connection, and one sent only for connections makes no reminder come.
- So each use has its own record of the places the member is inside.
- It keeps the newest position only. Turning one use off deletes that use's record,
  and the position too unless the other use may have it. Deleting the member's
  history clears all of it, as today.

## Reasons

- Not knowing must never read as "nobody home": people switch off heating on it.
- A state per place lets a fuzzy position spoil one place, not all.
- An old yes was given for less. Stretching it would start phones silently.
- Whoever opens Home Assistant sees the places there, so the offer says that "nobody
  in the family sees it" holds for NotHomeAlone only.

## Alternatives rejected

- **A list of places, empty or null:** one careless check reads null as "at none".
- **One `unknown` for the whole member:** a gym next door would hide that they are
  home.
- **404 or 410 on the old route:** "unavailable" in Home Assistant, not unknown.
- **Turning an old yes off:** Home Assistant would lose members who still share.
- **Places picked per connection or per member:** more to keep up with, for no asked
  need. It can come later.
- **Asking members before a tick counts:** they are told at once and can say no.
