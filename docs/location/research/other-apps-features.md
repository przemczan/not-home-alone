# Family location apps: features compared

What ten family-location and self-hosted tracking apps offer, which of those
features a family relies on, and which are worth having in NotHomeAlone.
Facts as seen on 2026-12-18; what the first version includes is for
[Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c).

## How to read this

- Every cell comes from an app's notes, which hold the source link for each
  fact: [hosted apps](location-apps-hosted.md) and
  [self-hosted apps](location-apps-self-hosted.md).
- **Y** has it, **P** partly or in a paid plan only, **N** doesn't,
  **?** not found in the sources read (not proof that it is missing).
  familyhub.pl's N means its app code has no such feature.
- Glympse shares for a set time rather than keeping a family map, so its
  sources say nothing about most rows.

## Feature by app

Apps: [Life360](location-apps-hosted.md#life360) (L360),
[Google Family Link](location-apps-hosted.md#google-family-link) (FL),
[Google Find Hub](location-apps-hosted.md#google-find-hub) (FH),
[Apple Find My](location-apps-hosted.md#apple-find-my-with-family-sharing) (Apple),
[FamilyWall](location-apps-hosted.md#familywall) (FW),
[familyhub.pl](location-apps-hosted.md#familyhubpl) (fh.pl, built but switched off),
[Glympse](location-apps-hosted.md#glympse) (Gl),
[OwnTracks](location-apps-self-hosted.md#owntracks) (OT),
[Traccar](location-apps-self-hosted.md#traccar) (TC),
[PhoneTrack](location-apps-self-hosted.md#nextcloud-phonetrack) (PT).

| Feature | L360 | FL | FH | Apple | FW | fh.pl | Gl | OT | TC | PT |
|---|---|---|---|---|---|---|---|---|---|---|
| **Map:** family group sees each other | Y | P | P | Y | Y | Y | P | Y | P | P |
| Each member chooses who sees them | P | N | Y | Y | Y | ? | Y | N | N | P |
| Parent sees child, not the other way | N | Y | N | N | N | P | N | N | P | N |
| **Updates:** in the background, all the time | Y | Y | Y | Y | Y | P | P | Y | Y | Y |
| Choice of how often (battery vs. freshness) | N | ? | ? | ? | ? | Y | ? | Y | Y | Y |
| Ask for a fresh location now | ? | ? | Y | ? | ? | Y | ? | Y | ? | ? |
| **Manual:** "share my location" now or for a set time | P | N | Y | Y | Y | Y | Y | P | P | P |
| Check-in ("I arrived", or alert if I don't) | Y | N | ? | Y | ? | N | ? | ? | ? | ? |
| **Places** with arrive and leave alerts | P | Y | Y | Y | P | P | ? | Y | Y | Y |
| Alert when someone is *not* somewhere in time | Y | ? | ? | Y | ? | N | ? | ? | ? | ? |
| **History** view | P | ? | ? | ? | ? | P | N | Y | Y | Y |
| How long history is kept | 2–30 days by plan | ? | ? | ? | ? | 0–30 days, chosen | ends with the share | until deleted | until deleted | purge setting |
| **Battery** level shown to others | Y | ? | Y | P | ? | N | ? | Y | ? | Y |
| Low-battery alert | Y | ? | ? | ? | ? | N | ? | ? | ? | ? |
| **Safety:** SOS to the family | Y | ? | ? | P | ? | P | ? | ? | P | ? |
| Crash detection | Y | ? | ? | Y | ? | N | ? | ? | ? | ? |
| Driving reports or speed alerts | P | ? | ? | ? | ? | N | ? | ? | Y | ? |
| **Precision:** share a rough area on purpose | P | N | ? | ? | ? | Y | ? | N | ? | ? |
| **Pause or hide** your location | Y | P | Y | Y | Y | Y | Y | Y | ? | ? |
| Others see that you paused | Y | P | ? | ? | ? | ? | ? | ? | ? | ? |
| **Notifications** pushed to the phone | Y | Y | Y | Y | Y | Y | ? | ? | Y | P |
| Self-hosted, no third party | N | N | N | N | N | N | N | Y | Y | Y |
| Price or licence | Free + paid | Free | Free | Free | Paid (Premium) | Paid (Ultimate) | Free | EPL / GPL | Apache-2.0 | AGPL / GPL |

Notes on the cells:

- **P for the map:** Family Link shows children to parents only; Find Hub and
  Glympse share person by person; Traccar and PhoneTrack link devices to
  accounts rather than to a family.
- **P for places:** Life360 caps them by plan (2 free); FamilyWall's are paid;
  familyhub.pl's are marked "Coming soon".
- **P for SOS:** Apple's Emergency SOS texts emergency contacts, not the
  family group; familyhub.pl's runs the other way, a parent asking a member,
  who must approve; Traccar's comes only from trackers that send one.
- **P for rough area:** Life360's Bubble hides the exact location for a
  while, but any member can burst it.

## What a family relies on

None of the sources publishes how often each feature is used, so this reads
what the apps keep free, on by default and common to all of them:

- **Common to the family apps:** the map with each member's last position
  and its age, places with arrive and leave alerts (paid in FamilyWall, "Coming
  soon" in familyhub.pl), and a way to pause. Life360 keeps the map, 2 places
  and 2 days of history free; Apple and Google build the map and place
  alerts into the phone at no cost.
- **Next most common:** battery level beside each member (Life360, Find Hub,
  and in the data of OwnTracks and PhoneTrack), and sharing for a set time.
- **Sold as extras:** longer history, more places, crash detection with
  emergency dispatch and per-driver reports, all in Life360's paid plans. They earn the vendor money but aren't what every app has.
- **Rare:** rough-area sharing (only familyhub.pl, plus Life360's Bubbles)
  and asking for a fresh location (Find Hub, familyhub.pl, OwnTracks).

## Worth having, and not for us

NotHomeAlone runs on one family's own server, with an Android app in Play
and F-Droid builds and no third party
([spec](../spec.md#constraints-from-earlier-decisions)).

Worth having:

- **A family map** of each member's last position, how long ago it was taken,
  and the battery level, as every family app has. Battery costs nothing: the
  phone sends it with each position, as OwnTracks and PhoneTrack do.
- **Who sees whom per member, and a pause the others see.** Every app lets a
  member pause; Life360 shows "Location Sharing Paused" so a parent isn't left
  guessing. The rules are for
  [Grilling: who shares with whom](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).
- **Places with arrive and leave alerts**, the feature behind "is she at
  school yet?", sent as the module's notifications. Whether the phone or the
  server checks them is for the
  [technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e).
- **"Share my location now" and "Ask for a fresh location"**, so a member
  who shares rarely can still answer, as in Find Hub, familyhub.pl and
  OwnTracks.
- **Short history with a retention setting**, days rather than months, purged
  on a schedule as in PhoneTrack, so the server stays small.
- **A choice of how often the phone sends**, as OwnTracks and familyhub.pl
  offer, trading freshness for battery.

Worth asking about, for the grilling:

- **Rough area instead of exact position** (familyhub.pl's ~500 m and ~5 km).
  It may be what lets an older child agree to share.
- **Check-in** ("I'm home") and the alert when someone isn't somewhere in
  time; useful, but each is a feature of its own.

Not for us:

- **Crash detection, driver reports and emergency dispatch** need sensor
  tuning, call centres or contracts with third parties. The
  phone's own emergency features cover crashes and SOS calls.
- **Public links for people outside the family** (Glympse, Find Hub,
  PhoneTrack): NotHomeAlone serves one family, and a link would send a
  member's location to people with no account.
- **An emergency request that overrides privacy** (familyhub.pl): it works
  against any consent rule the grilling sets.
- **Anyone bursting another's Bubble** (Life360): a pause that one member can
  undo for another isn't a pause.
- **iPhone-only features** (Apple's Check In and Precision Finding): iOS is
  out of scope ([spec](../spec.md#goal)).
