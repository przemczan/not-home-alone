# Location places and alerts

The family's places, who adds and deletes them, the arrive and leave alerts
each member picks, how places are checked, and how they reach search, links,
Chat and Calendar.

From [0009](decisions/0009-places-and-alerts.md#decision):

- A place is the family's: a name, a point dropped as a pin
  ([maps.md](maps.md#place-names)) and a radius, set per place when
  adding it, 150 m by default, from 50 m to 1 km
  ([0009](decisions/0009-places-and-alerts.md#decision)). Every member with view or edit sees it on the map, in search and
  through links. There are no private places.
- Any member with edit adds or changes a place; deleting it is for its
  creator, a Parent or an admin
  ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)).
- **Alerts:** each member chooses, per place and per person who shares with
  them, arrive, leave or both. Nothing is on until chosen, for the creator too.
- **Alerts follow sharing:** a member gets an alert about someone only while
  that person shares with them, "Share my location for a while" included. A
  pause or "Not sharing" stops the alerts; nobody is alerted that someone
  paused.
- **Checked on the server** from the positions phones send, in both builds;
  the phone runs no geofencing ([0003](decisions/0003-android-collection.md#decision)).
  A member is inside a place while their newest position is; arriving and
  leaving are the changes. Positions arriving late from a queue are checked in
  the order they were taken. How the fix's accuracy and a margin against
  flapping are counted is tuned on real positions in the build, as 0003's
  intervals are.
- **Search:** places by name; a result opens the map at the place.
- **Link target:** a place, titled with its name, opening the map at the
  place ([modules 0008](../modules/decisions/0008-links-between-modules.md)).
  A member's position is never a link target.
- **Links with other modules** ([0008](decisions/0008-first-version-and-later.md#decision)):
  "Send to chat" on a place, through Chat's item action
  ([modules 0018](../modules/decisions/0018-item-actions-through-the-shell.md),
  [chat](../chat/spec.md#send-to-chat)), with places added to the items Chat's
  spec lists; and a Calendar event's place may be one of the family's places,
  stored as a link, as a change in [Calendar](../calendar/spec.md).
