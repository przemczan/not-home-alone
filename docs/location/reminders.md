# Location reminders at a place

**Designed, not built yet.** The screens are in
[design/reminders.html](design/reminders.html), and the rules with their
reasons in [0011](decisions/0011-reminders-at-a-place.md).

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

- **Web:** a Reminders tab in Location, between Places and Sharing.
- **Android:** "Reminders" in the map's options, under "Places and alerts". It
  opens a screen of its own.
- **From an item:** "Remind me at a place" in the menu of a task, a shopping
  list or another item that can be linked, private ones included, except private
  notes. It fills in the item's title as the text and links the item. This is
  the only way to add a link; the form can only remove it.

The list has three groups: **Not working now**, **Set** and **Already
reminded**. A one-time reminder that came stays in the last for 30 days, or
until it is cleared, and "Set again" sets it once more. Deleting and clearing
happen at once, with Undo.

## Using your location

- **While you share,** a reminder about yourself uses the positions sent anyway.
- **While you don't,** the app offers "Use my location for my own reminders"
  after the reminder is saved. "Not now" keeps the reminder, not working.
- **The phone sends for this only while** the switch is on and a reminder about
  yourself is set. Nobody else sees those positions, and only the newest is
  kept ([data.md](data.md#tables)).
- **Pausing or stopping sharing doesn't stop it.** Those screens say so and
  hold the switch. It is also in the list's options on Android, in Your
  location, and on the web's Sharing page.
- **The phone's ongoing notification** says "Used for your own reminders.
  Nobody else sees it." While sharing, it says with whom, as today.
- **A Child without control** always shares, so has no switch.

## When it comes

- On a position at most 30 minutes old that is still inside the place, or for
  leaving still away from it.
- An arrival noticed late still counts while the member is there. A short stop
  noticed only after leaving is missed, and the reminder stays set.
- A place moved or resized makes nothing fire.
- **The notification** shows the reminder's text, then who arrived or left
  where. Tapping it opens the reminder, with the linked item one tap away.
- **In quiet hours** it isn't pushed and isn't sent later. It is in the
  notification list, and the reminder's row says when it came.

## When it can't work

It can still be saved, stays in the list and says why:

| Case | What the member sees | The way out |
| --- | --- | --- |
| The place was deleted | "The place was deleted" | Choose another place |
| No place of the kind is left | "No shopping places left" | Choose another place, or add one |
| The phone's location is off | "Your phone's location is off" | Turn on location |
| The permission is missing | "Your phone doesn't let the app use location" | Android's settings |
| The switch is off | "Your location isn't used for reminders" | Use my location |
| Added on the web while the phone sends nothing | "Waiting for your phone" | Open the app on it once |
| No Android app | "Needs NotHomeAlone on an Android phone" | Sign in on a phone |
| A session signed in as a shared device | It never sends your location | Sign in on a phone of your own |
| The person paused | "Paused until …", as on the map | None |
| The person stopped sharing | "Not sharing", as on the map | None |
| The map shows the member nothing about them | "Not sharing with you now", as place alerts say | None |

What the member may not do isn't offered: with view, "You" isn't among the
people. When nobody shares with them either, the list says so and has no plus.

About another person it never says more than the map does: not why, since when,
or where they were.
