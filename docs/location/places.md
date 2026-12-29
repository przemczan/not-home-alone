# Location places and alerts

The family's places, who adds and deletes them, the arrive and leave alerts
each member picks, how places are checked, and how they reach search, links,
Chat and Calendar.

From [0009](decisions/0009-places-and-alerts.md#decision):

- A place is the family's: a name, an icon, a point and a radius, set per
  place when adding it. The icon is one of eight (pin, home, family home,
  school, work, sport, swimming, shopping), the pin by default, and shows on
  the map and in the lists. The radius is 150 m by default, from 50 m to 1 km.
  Every member with view or edit sees it on the map, in search and through
  links. There are no private places.
- **Adding a place** starts with a search for an address or place
  ([below](#address-search)), or at where the member is now, or by a pin on
  the map; then the name, icon and radius on the map
  ([redesign, B.5 and B.6](design/redesign.html#s-b5)). In the Android app
  the search opens in the dock of the list of places, and the pin is a step of
  the form.
- Any member with edit adds or changes a place; deleting it is for its
  creator, a Parent or an admin
  ([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)).
- **Alerts:** each member chooses, per place and per person who shares with
  them, arrive, leave or both. Nothing is on until chosen, for the creator too.
- **Alerts follow sharing:** a member gets an alert about someone only while
  that person shares with them, "Share my location for a while" included. A
  pause or "Not sharing" stops the alerts; nobody is alerted that someone
  paused.
- **Reminders** tie something to do to such a moment, for the member who set it
  ([reminders.md](reminders.md)).
- **Places for connections:** a Parent ticks any number of places, so connections
  learn who is there, for members who chose it
  ([integrations](../integrations/home-assistant.md#places-for-connections)). The
  whole family may see which are ticked. The place that was Home before is ticked
  by the upgrade. **Built on the server only:** the place's form gets the tick with
  the [web app's](/tasks/7a342dca-db93-4b33-b8a9-d3f5f28fdf6a) and the
  [mobile app's](/tasks/23fed896-1b02-40f7-8bb5-783da871286f) parts.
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

## Address search

From [0005](decisions/0005-maps-and-place-names.md#amendment-2026-12-21-address-search):

- **Where it runs:** on the family's map file by default, or on the hosted
  map's own search ([maps.md](maps.md#address-search)). What is typed goes only
  to the server, or with a hosted map to the provider, and no position goes
  with it.
- **What is typed:** from 3 letters, at most 100. Letters match with or
  without accents.
- **What comes back:** at most 20 results, each a name, where it is, what kind
  it is and its point. The phone puts the family's own places first, orders
  the rest by distance from the member's last position, worked out on the
  phone, and shows the nearest 8.
- **Nothing is stored:** a place keeps its name, icon, point and radius, not
  the address it was found by.
