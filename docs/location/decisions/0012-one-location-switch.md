# 0012: One switch decides every use of a member's location

On, Paused or Off says whether the app may use a member's location at all. What
it is used for is chosen under it: who sees them, their own reminders at a place,
and integrations. Paused and Off stop all of them.

- **Status:** accepted, 2026-12-30, in [One location switch: On, Paused or Off decides every use of a member's location](/tasks/8c043cdd-e6e8-40f6-b9b1-ced9c375cbc4), with its [design](../design/one-switch.html). **Built on the server, in the web app and in the mobile app**: the [build plan](../../build-plan.md#after-part-16-one-switch-for-a-members-location) has its parts. The points marked "user" were agreed with the user. The others are the 14 choices [under "To approve"](../design/one-switch.html#approve) in the design. The user answered the design Gate, and on 2026-12-30 confirmed all 14 and the rule added later for "Share for a while" in app 0.13.0.
- **Replaces** parts of [0011](0011-reminders-at-a-place.md#what-0012-replaces), [integrations 0008](../../integrations/decisions/0008-places-for-connections.md#what-location-0012-replaces) and [mobile app 0038](../../mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md#what-location-0012-replaces). Each says which.

## Context

- Today the switch controls sharing with people only. With it Off, the phone can
  still send for own reminders ([0011](0011-reminders-at-a-place.md)) and for
  connections ([integrations 0008](../../integrations/decisions/0008-places-for-connections.md)),
  each by a consent of its own. "Off" doesn't mean off.
- Places for connections is released: server 1.31.0 and app 0.13.0, 2026-12-29,
  checked against the tag `web-1.31.0_mobile-0.13.0`. So members' yes to sending
  without sharing exists in real data.
- A member who never opened Location reads as On, as the server's default is "not
  stopped". On with nobody chosen counts as `off` for the phone.
- The app saves sharing before the disclosure opens. "Not now" leaves it on.

## Decision

### What each state allows

| Use | On | Paused | Off |
| --- | --- | --- | --- |
| **People** under "Who sees you", or in a "Share for a while" | See them on the map, in history and in alerts | See "Paused until …" | See "Not sharing" |
| **Own reminders** about themselves | Work. Setting one is enough (user) | Don't come | Don't come |
| **Integrations**, if chosen | Told `at`, `not-at` or `unknown` for each ticked place | Told `unknown` for every place | Told `unknown` for every place |
| **Check-in** | Sent | The app offers to turn on | The app offers to turn on |
| **The phone sends** | Only while something below needs it | Nothing until the end of the pause | Nothing |

- **While On, something needs it when** at least one of these is true:
  1. a person sees the member now;
  2. a reminder about themselves is set;
  3. the member shares with integrations by a yes that covers times when nobody sees
     them, a place is ticked, and a connection or webhook asks for it. An
     [older yes](#an-older-yes-to-integrations), or a Parent's for a Child, never makes
     the phone send by itself.
- **On with nobody is a normal state** (user). Nobody sees the member, and
  reminders work. When nothing needs their location, the phone sends nothing and
  shows no notification.
- **A pause ends by itself.** Then location is On again, with the same people and
  uses. The pause panel said so, so nothing is asked. The new app always reads when the
  pause ends, also for one set elsewhere, so that the phone starts again then.
- **Others never learn more than today.** Someone the member turned off can't tell
  that from Off.
- Turning off the last person says what the phone still sends for, if anything.

### Turning on

- **On the phone, location turns On only when the member taps Continue on the
  disclosure.** Nothing is saved before. The disclosure always comes before the
  phone's own prompt (user).
- **"Not now", Back and closing the app change nothing.** A reminder saved before
  the offer stays, and says that it waits for location.
- **When this phone already allows location all the time,** the same question opens
  as a panel without the disclosure, and its button is "Turn on".
- **On the web,** the question is a dialog, and "Turn on" saves it. No phone sends
  until the member has tapped Continue on the disclosure on that phone and allowed
  location there. One where both were done before starts when the app next opens, as
  today.
- **Every way to turn on names who will see the member,** by name, with a running
  "Share for a while" and its end. Each lets them choose "Nobody" there. The server
  stores exactly the people the screen named.
- **Who is picked when it opens:**

  | Turned on from | Picked at first |
  | --- | --- |
  | The switch, or "Turn on location" on the map | The people chosen earlier. With none, "Nobody", and people can be chosen there |
  | "Who sees you", for a person | That person and those chosen earlier |
  | "Share for a while", while Off | Only the people picked for it |
  | "Share for a while", while Paused | The people picked for it and those chosen earlier, for the reason below |
  | A reminder, integrations or a check-in, while Off | "Nobody". The people chosen earlier are one tap away |
  | A reminder, integrations or a check-in, while Paused | The people chosen earlier, as they see the member after the pause anyway |

- Picking "Nobody" clears "Who sees you" and ends the running shares for a while.
- **Undo, right after turning Off,** puts everything back without asking, within its
  6 seconds. It is the one exception, as nothing changed in between.
- It can't be turned on in a session signed in as a shared device.
- **Neither app offers a pause while Off.** A pause ends by turning on, so the people
  chosen earlier would see the member again without a screen having named them. The
  switch shows only On and Off then, in the web app and in the mobile app, though the design
  draws all three.

### Choosing a use while Off or Paused

| Use | While Off | While Paused |
| --- | --- | --- |
| A person | The offer. "Not now" doesn't add them | Added. They see "Paused until …", and the panel offers "Turn on now" |
| A reminder about yourself | Saved, then the offer | Saved. The form says it works after the pause, with "Turn on now" |
| Integrations | The offer. "Not now" leaves it off | Turned on. They are told `unknown` until the end, with "Turn on now" |
| Check-in, "Share for a while" | The offer, then it is sent | The same, as both are about now |

Turning a use off never asks, in any state.

### Pausing and turning off

- **Both panels say what stops,** only what applies: who sees "Paused until …" or
  "Not sharing", how many reminders, and that integrations are told "unknown".
- **They also say what that does** (user): "Everyone is out" can't come true
  meanwhile, as one unknown member is enough. It can again once the member is back,
  or turns integrations off and so leaves the list.
- **They say how to hide from the family only:** turn people off under "Who sees
  you", with a link to it.
- **Off opens its panel only when more than people stops.** Otherwise it is off at
  once, with Undo, as today.

### Integrations

- "What connections know" ends as a section of its own. **"Share with
  integrations"** is the last option under "Who sees you", off by default (user).
- **It shows only while something is connected** that may ask for it: a connection
  with the ability, or a webhook with one of the place events. A choice made before
  is kept while it is hidden, and the member is told when something new may ask, as
  today.
- **Its text says** that they learn only whether the member is at places a Parent
  ticked, naming them, never the position on the map (user), and who is told. As
  the text is right there, the switch saves at once while On.
- **With no place ticked** it says that they learn nothing yet. A Parent gets
  "Choose places", anyone else reads that a Parent can.
- The member reads "integrations", the name of the page in Settings, everywhere in
  Location: also in the tick on a place, its mark and the notifications. The code and
  the API keep `connections`.

### The phone doesn't allow location

The switch belongs to the account, the permission to each phone.

- **On that phone,** a row under the switch says "This phone doesn't let the app use
  your location", with "Allow". It opens the disclosure and then the prompt, or the
  phone's settings when the phone won't ask again.
- **On the web,** the row says that the member's phone doesn't send yet and what to
  do on it.
- **When the app next opens on a phone that hasn't allowed it,** and location is On
  and needed, the disclosure opens by itself, once per install. "Not now" leaves
  location On and this phone sending nothing. The row stays.
- Refusing the phone's prompt leaves location On, with the row.
- Integrations are told `unknown` and reminders say why, as today.

### New members, and Children

- **A new member starts Off.** Nothing asks them to turn it on beyond the map's
  button.
- **A Child without control has no switch** (user). Their location is always on, and
  they are asked for the permission when they first open the app, as today. Their own
  reminders work.
- **A Parent decides about integrations for them** (user). The Child sees the choice
  and can't change it. Such a yes covers only what the Child shares.
- **When a Child gets control,** the switch appears, On, with every Parent chosen, as
  today. The Parent's yes stays, for times when someone sees them.
- **When control is taken back,** the switch goes, and a pause or Off ends.
- A member who may only view Location has no switch and sends nothing. Their choices
  are kept.

### An older yes to integrations

A yes that covered only times of sharing is never stretched silently (user):

- It works while location is On and at least one person sees the member.
- On with nobody, integrations are told `unknown`.
- The member is asked once, by a notification, when that first happens. "Share with
  integrations" goes on offering "Allow it also when nobody sees you". The update to
  1.31.0 asked some of them already, but the server didn't keep whom: it cleared the
  mark for the whole family at once. So a few are asked a second time.
- A yes given in the new app covers every time that location is On.

## What the update does

It runs once, on the server. "People" means that at least one member sees them now,
or would without the pause, "Share for a while" included. **Reminders** is the
switch "Use my location for my own reminders". **Connections** is no, `older` (only
while sharing) or `also` (also without sharing).

| # | Today | Reminders | Connections | After | What stops | Told once | Asked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | On, people | on or off | no, older, also | On, same people | Nothing | No | No. `older`: when the last person goes |
| 2 | On, nobody | off | no | **Off** | Nothing, the phone sends nothing today | No | No |
| 3 | On, nobody | off | older | **Off** | Nothing, they are told `unknown` today | No | When they turn on |
| 4 | On, nobody | off | also | On, nobody. **Off** if only a reminder would start the phone, below | Nothing | If a reminder about themselves is set: that it works now, or that it waits | No |
| 5 | On, nobody | on | no, also | On, nobody | Nothing | No | No |
| 6 | On, nobody | on | older | On, nobody | Nothing, integrations stay `unknown` | No | Once |
| 7 | Paused, people | off | no, older | Paused, same end and people | Nothing | No | No |
| 8 | Paused, people | on | no, older | Paused, same end and people | Reminders, until the end | If a reminder about themselves is set | No |
| 9 | Paused, people | off | also | Paused, same end and people | Integrations, until the end | If something asks and a place is ticked | No |
| 10 | Paused, people | on | also | Paused, same end and people | Both, until the end | As in 8 and 9 | No |
| 11 | Paused, nobody | off | no | **Off** | Nothing | No | No |
| 12 | Paused, nobody | off | older | **Off** | Nothing | No | When they turn on |
| 13 | Paused, nobody | on | no, older, also | Paused, same end, then On with nobody | Reminders, and integrations with `also`, until the end | As in 8 and 9 | `older`: once, after the end |
| 14 | Paused, nobody | off | also | Paused, same end, then On with nobody. **Off** as in 4 | Integrations, until the end | As in 9 | No |
| 15 | Off | off | no | Off | Nothing | No | No |
| 16 | Off | off | older | Off | Nothing | No | When they turn on |
| 17 | Off | on | no, older | Off | Reminders | If a reminder about themselves is set | `older`: when they turn on |
| 18 | Off | off | also | Off | Integrations | If something asks and a place is ticked | No |
| 19 | Off | on | also | Off | Both | As in 17 and 18 | No |
| 20 | Never opened | off | no | **Off** | Nothing | No | No |
| 21 | Never opened | on | no | On, nobody | Nothing | No | No |
| 22 | A Child without control, whatever is stored | none | no, older | Always on, as today | Nothing | No | No |

- **Nobody becomes visible to anyone new.** Only rows 1 and 7 to 10 keep people, the
  same ones.
- **No phone starts sending.** Rows 2, 3, 11, 12 and 20 turn Off because the phone
  sends nothing today and the member never said yes to reminders or to sending
  without sharing. Left On, a reminder they had set would start their phone.
- **In rows 4 and 14, a yes to integrations isn't a yes to reminders.** When nothing
  asks for their places, or none is ticked, their phone sends nothing today. If a
  reminder about themselves is set then, they turn Off too, so that it doesn't start
  their phone. When the phone sends for integrations already, the reminder uses those
  positions and nothing new is sent.
- **Someone seen only through a "Share for a while"** is in row 1 or 7 to 10 while it
  runs. When it ends, the row for On with nobody that fits their yeses applies: Off in
  rows 2 and 3, and in row 4's exception.
- **A member who may only view Location** gets the state of their stored settings by the
  same rows, and is told nothing. So nothing starts by surprise if they may share later.
- In row 1 with a reminder set, the reminder comes from the shared positions, as
  today.
- "Never opened" with a connections choice doesn't exist: the choice makes a row, so
  those are On with nobody.
- The reminders switch a Child without control has stored is deleted, so it can't
  come back with control.
- **What they are told** is one notification with only what applies, such as "2
  reminders and integrations have stopped", and why. It opens "Your location", which
  goes on saying what waits. From there they turn on as anyone does,
  with "Nobody" picked at first.
- The news goes out at the server's first start. While Location is switched off, it
  waits for a later start, as in integrations 0008.

## The API

Additions only, as [architecture 0013](../../architecture/decisions/0013-api-version-lifetime.md)
asks.

| Part | From the release with this |
| --- | --- |
| `PUT /api/v1/location/switch` | New, edit. `{ "to": "on", "shareWith": [], "temporaryShareIds": [], "mayKnow"? }`, `{ "to": "paused", "until" }` or `{ "to": "off" }` → 200, the sharing settings. `on` stores exactly the named people, ends the other running shares and may set the integrations choice, all in one transaction. 403 `shared-device`, `child-without-control` |
| `location` in `GET /location/sharing`, in the member's own entry of `GET /location/members` and in an upload's answer | New: `on`, `paused` or `off`, the switch itself |
| `PUT /location/sharing` | Stays. The new apps use it for people and check-in recipients. Its `stopped` and `pausedUntil` still work |
| `sharing` in an upload's answer | Keeps its meaning: `on` only while someone sees the member. On with nobody stays `off` |
| `sendFor` | Stays, and is empty while Paused or Off. `own-reminders` while On and a reminder about themselves is set, `connections` while On and point 3 above holds |
| `sendForOwnReminders` | Stays: whether `sendFor` has `own-reminders` |
| `PUT /location/sending/phone`, `/location/reminders/phone` | Stay |
| `PUT /location/reminders/own-location` | Stays for older apps, below. The new apps don't call it |
| `ownLocation` in `GET /location/reminders` | Stays. `on` is true while location is On, and never for a Child without control, as today |
| `withoutSharing` in the connections answer | Replaced by **`whileNobodySees`**, whether the yes covers On with nobody. The old field stays beside it with the same value. `PUT { "mayKnow": true }` by the member sets both |
| `unknownBecause` and a reminder's `notWorking.reason` | **No new code.** App 0.13.0 can't read an answer with a code it doesn't know, so its reminders list, or its "What connections know", would fail to load |
| `not-sharing` in `unknownBecause` | Now: Paused, Off, or On with nobody and an older yes. The apps tell them apart by `location` and `whileNobodySees` |
| `own-location-not-used` in `notWorking` | Now: location is Paused or Off, with `pausedUntil` while Paused |

- **The member's own open apps hear of every change** by a new live event,
  `location.own-location-changed`. It carries nothing, and only that member's sessions get it.
  It is sent when the switch, the people, a "Share for a while" or the integrations choice
  changes, on any device. The apps then read the sharing settings, the choice and the
  members again. `location.reminders-changed` is sent with it, as app 0.13.0 knows that one and
  asks again what to send for. A pause or a "Share for a while" that ends by itself sends
  nothing, as the apps know its end. A phone with no open app hears of it in the answer to its
  next upload, as today.
- The old fields and routes stay at least 12 months.
- A route that can't be used in a state answers with a problem type of its own:
  409 `location-off`.
- `POST /location/check-ins` and `/temporary-shares` don't refuse while Paused or
  Off, as older apps have no offer to show. The new apps ask first.

### Older apps and other sides

Checked in their code.

| Side | With the new server |
| --- | --- |
| **App 0.13.0, On with nobody** | Reads `off` with `sendFor`, so it sends for reminders or integrations, with the right words in its notification |
| **App 0.13.0, Paused or Off** | `sendFor` is empty, so it clears its queue and stops. Its panels still say that reminders and connections go on, for reminders also to members who never used the old switch, as `ownLocation.on` is true while On. They don't, so it promises too much and never sends too much |
| **App 0.13.0, when a pause ends** | It starts again by itself if it was sending for people, or was paused on that phone. Sending only for reminders or connections and paused from elsewhere, it never reads the end, and starts when the app next opens |
| **App 0.13.0, location turned On elsewhere** | It starts when the app next opens. A phone that already allows location then sends without a new question |
| **App 0.13.0 flips the old reminders switch on** | While On: 200, nothing changes. While Off or Paused with nobody chosen: location turns On with nobody, which also ends the pause, and an `also` yes to connections works again, as that app says it does. Its offer after setting a reminder has the disclosure first. Its switch saves first and then opens the steps, as today, until it is updated. With people chosen, also in the offer after a reminder set in a pause: 409 `location-off`, and it says "Something went wrong. Try again." Turning On there would show the member to them |
| **It flips the switch off** | 200, nothing changes, and the switch reads on again, though the app says that the reminders stop. Deleting the reminder or turning location Off stops it |
| **App 0.13.0 allows connections while Off** | The yes is saved, location stays Off, and they are told `unknown`. The app wrongly gives as the reason that an earlier yes works only while sharing |
| **App 0.13.0 turns sharing on** | As today: the earlier people see the member, as its button says. It still saves before the disclosure, until it is updated |
| **App 0.13.0 checks in while Off** | Sent as today, by the member's tap, from Today. On the map the button is "Share my location" while Off, also for the members whom the update turns Off |
| **App 0.13.0 shares for a while, while Off** | With nobody chosen: location turns On for that share, and Off again when it ends, so that new members and those whom the update turned Off can go on using it. With people chosen, or while Paused: the share is saved and hidden, as today |
| **Older apps** | The same, without connections. One from before own reminders knows only `sharing`, and stops on `paused` and `off` |
| **Home Assistant integration 2.0.0** | Keeps the member's entities and shows them as unknown. "Everyone is out" stays off while one member is unknown, and "First one home" isn't sent |
| **Integration 1.x** | Unknown for everyone already, since server 1.31.0 |
| **Webhooks** | Get no call for a pause, for Off or for turning on |

- **A Paused or Off member is `unknown`, never `not-at`,** and stays listed. Only a
  member who turns integrations off leaves the list.
- **For integrations and own reminders, the first position after a pause or Off only
  records where they are.** People aren't told of an arrival either when the member was
  there all along. A move during the pause is told to them after it, as today.
- An automation in Home Assistant that starts when a member's tracker changes to
  home, without naming what it was before, starts after each pause. Its guide has to
  say so.

## The two tracks stay

A position sent only for reminders or integrations goes to the
[own track](../data.md#tables) of that use. It never reaches the map, history,
alerts, "locate now", another member's reminder or a Parent. Each use still reads
only positions taken for it.

- **A position taken while Paused or Off is refused for every use,** by when it was
  taken, not when it was uploaded. For people, each viewer's sharing periods say so, as
  today. For the own tracks, the server keeps since when location has been On, and a
  track takes only positions taken since then and since its use was chosen.
- **So a late upload never fills a cleared track.** A position taken before a pause and
  uploaded in it or after it counts only for whoever saw the member then, as today.

| Record | Cleared |
| --- | --- |
| The own track for reminders | Pausing or turning off, at once. No reminder about themselves is set any more |
| The own track for integrations | Pausing or turning off, at once. The choice is turned off. On with nobody and an older yes |
| Both | The history is deleted, the member is removed, or the module's data is deleted |
| The newest shared position and history | As today: a pause or Off hides them, and the history setting deletes them |

Clearing at once matters for integrations: otherwise the places from before a pause
would be told again when it ends, before any new position. Backups keep a cleared
position until newer backups replace them.

## Google Play

- **The disclosure's words don't change.** They name every use already. It stays at
  the top of the first step, before anything else, and again before the background
  step.
- **The first step** is "Turn on location", from wherever it opens. It has the
  disclosure, then who will see the member, then Continue and "Not now". It replaces
  "Share your location", "For your own reminders" and "What connections know". A
  Child without control keeps "Share your location".
- **The reviewer's steps:** Location › Turn on location › Continue, then the phone's
  prompt.
- **The review video needs a new take.** Its first two shots show "Share my location"
  and "Share your location", which are gone. Its preparation names the reminders and
  connections switches.
- **The privacy policy** says that the app takes no position until location is turned
  on, and that Paused and Off stop every use. The sentences about the switch for own
  reminders go.
- The texts of the released app stay in force until the release with this.

## Reasons

- "Off" should mean off. People turn to it when they want it all to stop.
- One switch is one thing to explain, to a member and to Google. The uses under it
  each say what they are for.
- Naming who will see the member keeps a reminder from becoming a way to be seen
  by accident.
- Setting a reminder about yourself is already a clear wish. A second switch only
  made it fail.
- The words an older app knows are kept, so no phone stops working before its update.

## Alternatives rejected

- **Turning members with reminders or connections to On at the update:** the people
  they chose before would see them again.
- **Leaving everyone On who reads On today:** a reminder set long ago would start
  the phone of a member who never said yes.
- **Pause for people only, with the rest going on:** this is today's rule, and the
  one the user wants gone.
- **`not-at` or leaving the list while Paused:** heating would go down on someone at
  home, or Home Assistant would delete their entities.
- **A new reason code for "location is off":** app 0.13.0 would fail to load the whole
  list of reminders.
- **Answering `sharing: "on"` for On with nobody:** app 0.13.0 would say that it
  shares the member's location.
- **Refusing older apps' check-ins while Off:** they would only say that something went
  wrong.
- **Letting a check-in through while Off in the new app:** it is one position sent by
  a tap, but then Off has an exception to explain. It is the alternative shown in the
  design.
