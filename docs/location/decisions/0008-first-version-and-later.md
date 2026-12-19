# 0008: The first version: map with battery, places, history, share for a while and check-ins

The first version has the family map with each member's battery level, places
with arrive and leave alerts, history of the times someone shared with you,
"Share my location for a while" and check-ins. SOS, precision levels and
other extras come later; driving reports and public links never. Location
defaults to edit for both roles, has one Today card, finds places in search,
makes a place a link target, and requires no other module.

- **Status:** agreed, 2026-12-19, with the user, in [Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c).

## Context

- The research found the map, places with alerts and a pause in every family
  app; battery level and sharing for a set time next; rough-area sharing and
  check-ins rarer; crash detection and driver reports sold as extras that
  need third parties
  ([features compared](../research/other-apps-features.md#what-a-family-relies-on)).
- Who sees whom is fixed: you see, and hear about, only someone who shares
  with you ([0001](0001-family-map-and-who-shares.md)); a Child without
  control can't pause, and a Child with control shares like a Parent
  ([0002](0002-child-control-and-consent.md)).
- The technical ADRs already fix history retention
  ([0006](0006-storage-and-retention.md)), "locate now"
  ([0007](0007-live-position-and-locate-now.md)), places checked on the
  server ([0003](0003-android-collection.md)) and places added by a pin
  ([0005](0005-maps-and-place-names.md)).
- Every module declares role defaults, Today cards, search, a link target,
  settings, part switches and required modules
  ([module contract](../../modules/spec.md#the-module-contract)).

## Decision

**In the first version.**

- **The family map** ([0001](0001-family-map-and-who-shares.md)) with each
  member's newest position, how long ago, and their **battery level**, sent
  with each position.
- **Places with arrive and leave alerts:** the rules are in
  [0009](0009-places-and-alerts.md).
- **History:** a viewer picks a day, within the family's history setting
  ([0006](0006-storage-and-retention.md)), and sees a member's path. They see
  only positions taken while that member shared with them: never a time the
  member was paused, not sharing, or sharing with others only.
- **"Share my location for a while":** a member with edit picks members, any
  with Location view or edit, and a length: 1 hour, until a time, or until they
  stop. Those members see them on the map, in history and in place alerts for
  that time, as anyone they share with ([0001](0001-family-map-and-who-shares.md)).
  It adds to whom the member shares with; it never ends a Child's sharing
  with Parents.
- **Check-in:** one tap ("I've arrived", "I'm home") sends members the sender
  picks, any with Location view or edit, a notification with the position.
  Only a member with edit checks in, as view never shares a position
  ([0001](0001-family-map-and-who-shares.md#decision)).
  It is a notification type of its own, so quiet hours and each member's
  switches apply. The sender may also post it to the family chat while Chat
  is on.
- **Already decided and in the first version:** pause and "Not sharing"
  ([0001](0001-family-map-and-who-shares.md),
  [0002](0002-child-control-and-consent.md)) and "locate now"
  ([0007](0007-live-position-and-locate-now.md)).

**Later**, each needing its own decision first:

- "Not there in time" alert ("Anna hasn't reached School by 8:15").
- Low-battery alert.
- SOS to the family.
- Precision levels: a rough area (about 500 m or 5 km) instead of the exact
  position, per member shared with.
- Crash detection, and emergency dispatch or call centres.
- An emergency request that overrides a pause or privacy. As 0001 and 0002
  stand, nobody sees a member who doesn't share with them, so this needs
  those ADRs changed first.
- A member choosing how often their phone sends, beside the adaptive modes of
  [0003](0003-android-collection.md).
- "Share my location for a while" sent as a chat message.

**Never:**

- Driving reports and speed alerts.
- Public links for people outside the family.

**The module contract.**

- **Role defaults:** edit for a Parent and for a Child
  ([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).
  A Parent still shares with nobody until they choose
  ([0001](0001-family-map-and-who-shares.md)); a Child shares with every
  Parent once the app is set up, and gets the one-time notice
  ([0002](0002-child-control-and-consent.md)). A Parent sets a Child's
  permission to view or none to stop it.
- **Today card:** one card listing each member who shares with you, with
  their place name or "near …" ([0005](0005-maps-and-place-names.md#decision)),
  how long ago, and battery. Its empty state invites the member to share.
- **Search:** the family's places, by name; a result opens the map at the
  place.
- **Link target:** a place, titled with its name, opening the map at the
  place ([modules 0008](../../modules/decisions/0008-links-between-modules.md)).
  A member's position is never a link target.
- **Links with other modules in the first version:**
  - "Send to chat" on a place, through Chat's item action
    ([modules 0018](../../modules/decisions/0018-item-actions-through-the-shell.md),
    [chat](../../chat/spec.md#send-to-chat)), with places added to the items
    Chat's spec lists for it;
  - a Calendar event's place may be one of the family's places, a link to
    the place, as a change in Calendar
    ([calendar](../../calendar/spec.md));
  - a check-in may also be posted to the family chat, as above.
- **Settings:**
  - family, set by admins: how long history is kept
    ([0006](0006-storage-and-retention.md)), the map area and the hosted map
    ([0005](0005-maps-and-place-names.md));
  - member: whom they share with, pause, "Share my location for a while",
    alerts per place and person ([0009](0009-places-and-alerts.md)), and
    check-in recipients;
  - on a Child's page, for Parents: "Decides about their own location"
    ([0002](0002-child-control-and-consent.md)).
- **Part switches:** none declared in the first version
  ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)).
- **Required modules:** none
  ([modules 0016](../../modules/decisions/0016-required-modules.md)). Posting
  a check-in to chat and "Send to chat" show only while Chat is on.

## Reasons

- The first version answers "where are the kids, and are they there yet?"
  with what every family app has, and battery explains a phone gone quiet at
  no cost.
- Parents share with nobody by default, so "Share my location for a while"
  and check-ins are how a Parent says "I'm on my way" or "I'm home" without
  sharing all the time.
- History limited to the times someone shared with you keeps 0002's privacy
  for a Child with control and a Parent's own choice: starting to share never
  reveals the days before.
- Edit by default for a Child serves the reason the module exists; the
  Parents still decide per Child with view or none.
- A place is the only named item Location has, so it is what search, links,
  Chat and Calendar use.
- Requiring nothing keeps Location usable in a family without Chat or
  Calendar.

## Alternatives rejected

- **Places, history, check-ins or "share for a while" later:** the user
  chose them for the first version.
- **History of a member's whole retention for anyone who sees them now:**
  would show positions from times they didn't share with the viewer.
- **History for the member only, or none in the first version:** Parents
  couldn't see where a Child was earlier in the day.
- **A low-battery alert in the first version:** needs thresholds and a
  notification type; it comes later.
- **SOS and precision levels in the first version:** SOS must be reliable and
  must not pass for an emergency service; precision changes places, alerts
  and history for every viewer. Both come later.
- **Crash detection, emergency dispatch and an override request on the never
  list:** the user kept them for later.
- **View or none as a Child's default:** each Parent would have to turn
  Location on per Child before it does what it is for.
- **A Today card of arrivals and leaves only, or no card:** "where is
  everyone?" is the glance Today is for.
- **Members in search, or no search:** members are found elsewhere; places
  are Location's named items.
- **Check-ins to everyone who sees the sender, or past quiet hours:** the
  sender picks the audience, and "I'm home" isn't urgent.
- **Hiding battery level, or admins switching check-ins off:** more settings
  with no decision asking for them.
- **Places and check-ins as parts:** switching parts comes later.
- **Requiring Chat or Calendar:** every first-version feature works alone.
