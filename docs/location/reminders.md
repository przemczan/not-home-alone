# Location reminders at a place

**Built** on the server, in the web app and in the mobile app. The routes are in
[api.md](api.md#routes), the screens in
[design/reminders.html](design/reminders.html), what the phone does in
[android.md](android.md#the-location-service), and the rules with their reasons
in [0011](decisions/0011-reminders-at-a-place.md).

The one location switch of [0012](decisions/0012-one-location-switch.md) is **built on the
server, in the web app and in the mobile app**, in
[With one location switch](#with-one-location-switch).

A member's own reminders for when they, or someone who shares with them,
arrive at or leave one of the family's places.

## A reminder

- **What it holds:** a text of up to 200 characters; who it is about; arrives or
  leaves; one saved place, or any place with the same icon; once (the default)
  or every time; and optionally a link to an item.
- **Only its owner** sees it. A member sets reminders only for themselves, at
  most 100 at a time.
- **About yourself** needs edit. **About someone else** needs view, and the
  form offers the people the map shows.
- **"Any place of a kind"** is offered for an icon that at least two places
  have, never for the plain pin. It covers places added later.
- **Already there:** it comes on the next arrival, and the form says so. About
  someone else, the form says it only while they share with you.

## Where it is found

- **Web:** a Reminders tab in Location, between Places and Your location.
- **Android:** "Reminders" in the map's options, after "Places and alerts". It
  opens a screen of its own. `/location/reminders/<id>`, as from a reminder's
  notification, opens that one.
- **From an item:** "Remind me at a place" in the menu of a task, a shopping
  list or another item that can be linked, private ones included, except private
  notes. It fills in the item's title as the text and links the item. This is
  the only way to add a link; the form can only remove it.

The list has three groups: **Not working now**, **Set** and **Already
reminded**. A one-time reminder that came stays in the last for 30 days, or
until it is cleared, and "Set again" sets it once more. Deleting and clearing
happen at once, with Undo.

## Using your location

The server goes by the member's one switch: On, Paused or Off. The web app and the mobile app
are as in [With one location switch](#with-one-location-switch). App 0.13.0 and older, and the
app with a server from before the switch, show the switch "Use my location for my own
reminders" ([what it does with a newer server](api.md#with-one-location-switch)), as follows.

- **While you share,** a reminder about yourself uses the positions sent anyway.
- **While you don't,** the app offers "Use my location for my own reminders"
  after the reminder is saved. "Not now" keeps the reminder, not working. On
  Android the offer leads on to the permissions the phone still needs
  ([android.md](android.md#permissions-in-steps)).
- **The phone sends for this only while** location is On and a reminder about
  yourself is set. Nobody else sees those positions, and only the newest is
  kept ([data.md](data.md#tables)).
- **Paused and Off stop it.** The pause and stop screens of app 0.13.0 and older still say
  that it goes on, and hold the old switch. That is also in the list's options on Android and
  in Your location.
- **The phone's ongoing notification** says "Used for your own reminders.
  Nobody else sees it." While connections use it too, it names both, and while
  sharing, it says with whom.
- **A Child without control** always shares, so has no switch.
- **Beside connections:** the phone also sends for
  [connections](../integrations/decisions/0008-places-for-connections.md#when-the-phone-sends-for-it),
  by a choice of its own. Neither use turns the other on or off, and a position sent
  only for connections makes no reminder come.

## When it comes

- On a position at most 30 minutes old that is still inside the place, or for
  leaving still away from it.
- An arrival noticed late still counts while the member is there. A short stop
  noticed only after leaving is missed, and the reminder stays set.
- Someone who was at the place all along isn't told: the position before the
  arrival must have been taken after the reminder was set, or at most 30 minutes
  before it was set.
- A place added, moved or resized makes nothing fire.
- **The notification** shows the reminder's text, then who arrived or left
  where. Tapping it opens the reminder, with the linked item one tap away.
- **In quiet hours** it isn't pushed and isn't sent later. It is in the
  notification list, and the reminder's row says when it came.

## When it can't work

It can still be saved, stays in the list and says why. The server works out the
code, and the apps only show its words:

| Case | Code | What the member sees | The way out |
| --- | --- | --- | --- |
| The place was deleted | `place-deleted` | "The place was deleted" | Choose another place |
| No place of the kind is left | `no-place-of-the-kind` | "No shopping places left" | Choose another place, or add one |
| The phone's location is off | `phone-location-off` | "Your phone's location is off" | Turn on location |
| The permission is missing | `phone-permission-missing` | "Your phone doesn't let the app use location" | The phone's settings |
| Location is Paused or Off | `own-location-not-used` | "Your location isn't used for reminders" | Use my location |
| Added on the web while the phone sends nothing | `waiting-for-phone` | "Waiting for your phone" | Open the app on it once |
| The app is too old to send for own reminders | `app-too-old` | "Update NotHomeAlone on your phone" | Update the app |
| No mobile app | `no-android-phone` | "Needs the NotHomeAlone app on a phone" | Sign in on a phone |
| A session signed in as a shared device | `shared-device` | It never sends your location | Sign in on a phone of your own |
| The member has only view now | `view-only` | "You can't send your location any more" | A Parent or an admin gives edit back |
| The person paused | `person-paused` | "Paused until …", as on the map | None |
| The person stopped sharing | `person-not-sharing` | "Not sharing", as on the map | None |
| The map shows the member nothing about them | `person-not-shown` | "Not sharing with you now", as place alerts say | None |
| The person's location is off, a Child without control | `person-location-off` | "Location off", as on the map | None |

While someone sees the member, their phone sends anyway, so nothing about an old app
applies: their reminders work with an older app too.

What the member may not do isn't offered: with view, "You" isn't among the
people. When nobody shares with them either, the list says so and has no plus.

About another person it never says more than the map does: not why, since when,
or where they were.

## With one location switch

**Built on the server, in the web app and in the mobile app**
([0012](decisions/0012-one-location-switch.md)). It replaces
[Using your location](#using-your-location):

- **Setting a reminder about yourself is enough.** The switch "Use my location for my own
  reminders" is gone. The phone sends for reminders while location is On and one about
  yourself is set, also when nobody sees you.
- **Paused and Off stop them.** The panels say how many. After a pause they work again by
  themselves.
- **Set while Off,** the reminder is saved, then the app offers to turn location on, with
  "Nobody" picked at first. "Not now" keeps the reminder, waiting for location.
- **Set while Paused,** it is saved and works after the pause. The form says so, with
  "Turn on now".
- **When it can't work,** `own-location-not-used` means that location is Paused or Off,
  with `pausedUntil` while Paused. No code is added, as app 0.13.0 couldn't load the
  list with one it doesn't know.

Reminders about someone else don't change.

## On an iPhone

An iPhone sends its location for own reminders as Android does, with the same offer. How it
collects positions, and what that means for how soon a reminder comes, is in
[mobile app 0038](../mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md).

`SendingWithoutSharing` (`location/phone/SharingCheck.kt`) is the one place that
says whether an app can send while the member doesn't share, for own reminders and
for connections, which it also reports to the server. The screens ask it and never check for iOS.
