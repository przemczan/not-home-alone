# Calendar spec

The Calendar module keeps the family's events: what an event holds, its
screens, who sees it, birthdays, time zones, reminders, comments, the iCal
feed, outside calendars, and who may do what.
Open questions are in the [README](README.md#open-questions).

## The module

- It is one of the five initial modules, and can be switched off for the
  whole instance ([modules](../modules/spec.md)).
- Members use it, each with their own account
  ([accounts-and-access](../accounts-and-access/spec.md)).
- familyhub.pl's calendar is the model; which features are in now and later
  is in [product 0010](../product/decisions/0010-calendar-scope.md).

## An event

- An event holds a title, a start and an end or all day, a place, a
  description, a category and the members taking part; it may repeat daily,
  weekly, monthly or yearly, with an end
  ([product 0010](../product/decisions/0010-calendar-scope.md)).
- Day, week, month and list views, with a filter by member and a colour per
  member; comments with @mentions; send an event to chat. The views are
  FullCalendar 7's, restyled to the design system
  ([design-system 0011](../design-system/decisions/0011-fullcalendar-views.md)).
- **The place** is text the member writes, or one of the family's places from
  Location, stored as a link (`placeLink`, a `StoredLink`) and never with a
  copy of its name. It is resolved on every read for the member asking, as in
  [modules 0017](../modules/decisions/0017-links-as-built.md). The form's
  "Place given as" toggle, **Write it** or **Family place**, shows only while a
  place picker is available: Location is on and the member has view on it, and
  the shell offers it, so Calendar never imports Location
  ([modules 0019](../modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md)).
  Without one the form has the text field only. The event's page and sheet show
  a place link as a chip ("Not available" or "Location is switched off" when
  the member can't open it) and the text as it is. A place and a place link
  together are 400 `validation-failed`, and a place link the member can't open
  is 400 `validation-failed` with the reason `link-not-available`. Only a link
  newly set is checked, so changing other fields of an event whose place is
  gone still works.
- **The views** ([0009](decisions/0009-calendar-views-as-built.md)): weeks
  start on Monday, and the view, the date and the filters are kept in the
  address. An event shows in the colour of its first participant in family
  order, with a dot for each, or its owner's when nobody takes part. The
  member filter keeps the events of the members picked. Tapping an event
  opens that occurrence; with edit, clicking a month day or a time slot opens
  the new event form on that day, all day, or at that time. Events are moved
  through Edit, not by dragging. On a phone the month shows dots in member
  colours, and a tap on a day only picks it: its events are listed under the
  grid, ending with "New event on this day" for a member with edit.
- **Taking part** is a list of members with view or edit on the calendar. It
  decides who gets the default reminder and who sees the event under "Only
  events I take part in", never who may edit it
  ([0006](decisions/0006-edit-and-delete.md)).
- One occurrence, this and the following ones, or the whole series can be
  changed or deleted; how each is stored is in
  [0008](decisions/0008-events-core-as-built.md).

## The screens

The layout follows the [redesign mockup](redesign-mockup.html), and outside
calendars their [approved mockup](outside-calendars-mockup.html).

- **The calendar page** has a toolbar card (the range with Back, Today and
  Forward, the view, then the filters), the calendar's own card, and
  Upcoming birthdays. On a phone, under 768px, the filters fold behind a
  "Filters" row that says whose events are shown and how many outside
  calendars are hidden. "Calendar settings", a gear alone on a phone, opens
  `/calendar/settings`, which holds the
  [outside calendars](#outside-calendars-on-the-web) and the phone calendar's
  feed link. Upcoming birthdays is a side
  card from 1280px, and a folded card above the calendar under that.
- **The event form** opens over the page it is started from, never as a page
  of its own: a dialog from 768px, a bottom sheet on a phone. "New event", at
  `/calendar/new`, opens over the calendar; Edit opens "Edit the event" over
  the event's page. Under the title it has three groups: **When** (all day,
  start, end, time zone, repeat), **Details** (category, a Birthday's year of
  birth, place, description) and **Who** (private, for a new event, and who
  takes part). Its buttons are Cancel, then "Make the event" or "Save
  changes".
- **Opened by another module:** through the web surface's `newEvent`, such as
  chat's "Make an event" on a date poll. `?date=` or `?start=` gives the day or
  time, and the history state (`newEventTitle`) the title, cut to the title's
  limit; anything but text, or no state, leaves it empty. The title is never in
  the address
  ([modules 0020](../modules/decisions/0020-new-event-through-the-shell.md)).
  The Android app offers the form through `ModuleEntry.newEvent`, in the dock
  of the screen that asks
  ([mobile-app 0031](../mobile-app/decisions/0031-new-event-form-through-the-shell.md)).
- **Send to chat:** the event page's ⋯ menu ("More actions"), after Edit,
  Share and Delete, holds "Send to chat". The menu shows only while it holds
  an item. The action posts a link to the event in a conversation the member
  picks ([chat](../chat/spec.md#send-to-chat)). The link names the series
  (the event's id), never one occurrence
  ([modules 0017](../modules/decisions/0017-links-as-built.md)). For a repeating
  event the message text starts with the opened occurrence's date and time, as
  the page's When shows it, such as "Fri 19 Dec, 18:00"; the member may change
  or clear it. A private event never shows it, nor does a page while chat is
  switched off or for a member without edit on chat. It needs a connection.
- Closing or saving the new event form goes back to where it was opened, or,
  opened by its address alone, to the calendar at the event's day. Saving an
  edit shows the saved event's page in place of the old one, as "This and
  following" makes a new event.

## Who sees an event

- Every event has an owner, the member who made it. An event is **shared** by
  default: every member with view on the calendar sees it
  ([0006](decisions/0006-edit-and-delete.md)).
- The owner may make an event **private**: only they see it, never a Parent
  or an admin, and nobody else takes part
  ([accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
- The owner may share a private event later; a shared event stays shared.
- Events aren't shared with chosen members; surprise events are Later.
- **Links from other modules** reach an event or a repeating series the
  member sees, by its event id: the whole series, never one occurrence, so a
  link still works after an occurrence is moved, changed or deleted, or the
  series is split by "This and following". It shows the title and opens
  `/calendar/events/<id>` at its first occurrence. A profile birthday is no
  link target
  ([modules 0017](../modules/decisions/0017-links-as-built.md)).

## Search

The server finds events, past and future, by title, description and place, 50 a
page with how many there are in all. Each word typed must be the start of a word
of these, without case, accents or punctuation: "lodz" finds "Łódź". A place
that is a link is found by its title only by a member who may open it.

- Events that aren't over come first, the soonest first; then past ones, the
  latest first.
- A repeating event is found once, at the occurrence going on or the next one,
  or at its last once the series has ended.
- An occurrence changed apart from its series is found by itself when its own
  text matches and the series' doesn't, such as one renamed.
- A private event is found by its owner only, as everywhere.
- Members' profile birthdays aren't among them: the app has them already.

Search needs only view.

## Birthdays

From [0001](decisions/0001-birthdays.md) and
[0010](decisions/0010-birthdays-as-built.md):

- A member's optional profile birthday (day and month, year optional) shows
  by itself as a yearly all-day item, worked out from the profile when the
  calendar is read: nothing is stored, and a removed member's birthday goes
  with them. It is read-only in the calendar, never edited or deleted there:
  opening it opens the member's profile, where it is changed.
- Anyone else's birthday is a hand-made yearly event in the "Birthday"
  category, with an optional year of birth that only a Birthday event may
  have.
- Both show "Turns {age}" when the year is known. A profile birthday's day
  and month show to every member, and so does its year when given; a Child's
  is set by the Child or any Parent
  ([accounts 0020](../accounts-and-access/decisions/0020-profile-birthday.md)).
- "Only events I take part in" keeps every profile birthday, which belongs to
  the whole family; a hand-made birthday follows who takes part, like any
  event.
- **Upcoming birthdays** is a card on the calendar with the 5 nearest
  birthdays in the next year (Today, Tomorrow, or the date, with "Turns
  {age}"). "Show all" opens a page of the next 12 months grouped by month.
  "Add birthday" opens the new event form as a yearly all-day Birthday, for a
  member who may edit.

## Time zones

From [0004](decisions/0004-time-zones.md):

- The family has one time zone, a family setting, by default the server's at
  install; admins set it in Settings › Family, and the first admin confirms
  it at set-up ([accounts 0021](../accounts-and-access/decisions/0021-family-time-zone.md)).
- A timed event keeps its own time zone, by default the family's, and may
  pick another. It is stored as local time plus its IANA zone; repeats are
  worked out in that zone, so they keep their local time across
  daylight-saving changes ([0007](decisions/0007-recurrence-library.md),
  [0008](decisions/0008-events-core-as-built.md)).
- Screens show times in the device's time zone; when that differs from the
  family's, a note such as "Times in New York time" shows, with a switch to
  family time.
- All-day events and birthdays are dates, the same everywhere.

## Today card

The card `today` on the Today screen ([modules](../modules/spec.md#today-cards)):

- **Events:** today's events, in the calendar's shown time zone, which is the
  device's. Birthday-category events are left out here, as they show under
  birthdays. When the device's zone differs from the family's, a "Times in …
  time" note shows, as on the calendar.
- **Outside events** of today show among them, marked and opened as on the
  [calendar](#outside-calendars-on-the-web).
- **Birthdays:** those of the next 7 days, today included, at most 3, then
  "Show all birthdays", which opens the birthdays page.
- **Reads:** only `listCalendarOccurrences`, `listUpcomingBirthdays` and, for
  the names and colours of outside events, `listOutsideCalendars`, so a private
  event shows only to its owner, as on the calendar.
- Kept current by the calendar's `liveQueries`; it moves to the next day at
  midnight. It has loading, empty and error states, in English and Polish.
- **In the mobile app** a section takes the card's place: the next event as
  a card, all-day events and today's birthdays, then "Later today". The other
  birthdays open from "Upcoming birthdays" in Today's options.

## Reminders

From [0005](decisions/0005-reminders.md):

- **Default**, in each member's calendar notification settings, for events
  they take part in: timed events 1 hour before; all-day events the day
  before at 18:00.
- **Per event**, on any event they can see, a member may change their own
  reminders, up to 3, or turn them off. The creator never sets others'.
- **Times offered:** at start, 5, 10, 15 or 30 minutes, 1 or 2 hours, 1 or 2
  days, or 1 week before; for all-day events, on the day, 1 day, 2 days or 1
  week before, at a time the member chooses.
- **Birthdays** remind every member who sees them, by default on the day at
  08:00, switchable off.
- An event a member doesn't take part in reminds them only if they set a
  reminder on it.
- Reminders fire at the event's real moment, wherever the member is.
- Delivery: stored with their moment in UTC, moved when the event or its
  repeats change, sent by the [notifications](../notifications/spec.md#reminders)
  domain and held back from push in quiet hours
  ([notifications 0002](../notifications/decisions/0002-reminder-scheduling.md),
  [0003](../notifications/decisions/0003-quiet-hours-and-settings.md)).

As built in [0011](decisions/0011-reminders-as-built.md):

- **Settings.** The Calendar card of Account › Notifications has three rows:
  timed events (minutes before, or None), all-day events and birthdays (days
  before at a time, or None). The times follow the member's own time zone. A
  time not offered answers 400.
- **On the event page.** "My reminders" shows what the member gets, such as
  "Default: 1 hour before". Change sets up to 3 from the times offered for the
  occurrence's kind; "Turn off" and "Use my default" go with it. On a
  repeating event they apply to every repeat. Only the member's own row
  changes, and an event they can't see answers 404.
- **Who is reminded of an occurrence:** a member with their own reminders gets
  those, or none when they turned them off; otherwise, on a Birthday event,
  every member who sees it gets the birthday default; otherwise a member who
  takes part gets the timed or all-day default; otherwise nobody.
- **Moments.** Timed: the real start less real minutes. All-day and
  birthdays: the chosen time on the day, that many days before the first day,
  on the member's own wall clock.
- **Kept in step.** Making, editing in any scope, splitting, sharing,
  changing who takes part or the category, and deleting an event re-time its
  reminders in the same transaction; so do a member's settings, their time
  zone, a profile birthday and a member joining. A removed member's settings,
  own reminders and the reminders of their birthday go.

## Comments

From [0006](decisions/0006-edit-and-delete.md) and
[0012](decisions/0012-comments-as-built.md):

- **Who comments:** any member with view on the calendar who sees the event.
  On another member's private event, listing, adding and deleting comments all
  answer `not-found` (404), for Parents and admins too.
- **A comment** is plain text, 1-2000 characters once trimmed. It can't be
  changed, only deleted, and is listed oldest first with no paging.
- **Mentions** are stored as the token `<@memberId>`, never the name
  ([design-system 0014](../design-system/decisions/0014-comments-and-mentions.md)).
  A mention of an id that isn't a family member is refused with
  `unknown-mention` (422) and nothing is saved.
- **Mention candidates** in the app are the calendar's participants without
  the author. A private event has none.
- **Deleting** a comment is for its author, a Parent or an admin; anyone else
  gets 403.
- **Where a comment lives:** on the event row that was opened: the series row
  (or a single event), or a changed occurrence's own row.
  - Every plain occurrence of a series shows the series' comments; a changed
    occurrence starts with none.
  - "This and following" makes a new series row; old comments stay on the
    ended part. A changed occurrence moved into the new series keeps its own.
  - A changed occurrence that is dropped or deleted loses its comments, as
    does a deleted series.
- **Profile birthdays** take no comments, as they aren't stored events. A
  hand-made Birthday event is a normal event and does.
- **Routes:** `GET` and `POST /api/v1/calendar/events/:eventId/comments` take
  an optional `?occurrence=<key>`. The server uses the changed occurrence's
  own row for that key, otherwise the event or series; with no key, the first
  occurrence, as the event page does. `DELETE .../comments/:commentId` needs
  no key: the comment must belong to the event or series or one of its changed
  occurrences. An answer holds `eventId` (the series) and `occurrence` (the
  changed occurrence's key, or null).
- **Live:** adding and deleting a comment send `calendar.comment-added` and
  `calendar.comment-deleted`, each `{ eventId, commentId }`; a private
  event's go to its owner only, others to the family
  ([live-updates](../live-updates/spec.md)).
- **Notifications:** see [below](#notifications).

## Notifications

- **`calendar.mentioned`**, "You were @mentioned in a comment": sent to each
  member a comment mentions who can see the event, never to its author. Its
  item is the comment's id; its params are `authorName` and `eventTitle`,
  never the comment's text. It links to
  `/calendar/events/{eventId}?at=<key>`: the changed occurrence's key, or the
  series' next occurrence (not one changed apart) when sent. Visible only
  while the event is visible to the member. Withdrawn when the comment is
  deleted, including when its event, series or changed occurrence is deleted
  or a removed member's private events go. English and Polish texts; the
  setting shows with the calendar's other notification types.
- Reminders are in [Reminders](#reminders).

## The iCal feed

From [0002](decisions/0002-ical-feed.md),
[0003](decisions/0003-feed-secret-link.md) and, as built,
[0013](decisions/0013-ical-feed-as-built.md):

- Each member may have one read-only feed link for their phone's calendar. The
  feed is `GET /api/v1/calendar/feed/<token>`, with `.ics` after it or not,
  answered with no session
  ([modules 0015](../modules/decisions/0015-secret-link-access.md)).
- It holds every event the member may see (shared events, their own private
  ones, birthdays), or with "Only events I take part in", just those and every
  profile birthday. It uses the same view check as the screens.
- Repeats go as repeat rules, each timed event with its `VTIMEZONE`; comments,
  reminders and participants are left out; events that ended more than 1 year
  ago go. `LOCATION` is the event's text, or the title of its place link,
  resolved for the feed's member when the feed is read and empty while they
  can't open the place. A changed occurrence the member isn't in is left out of
  their series, and one they are in of a series they aren't goes in as its own
  event.
  The feed isn't translated: a profile birthday's title is English.
- **The secret:** 256 bits of randomness, only its SHA-256 stored, shown once
  when made, compared in constant time, and cut to the link's public id in
  server logs. The token is `<12-character public id>_<43-character secret>`.
- **Shown once.** On the calendar settings page, a link just made by "Make
  link", or by confirming "Make a new link", opens in "Your phone calendar
  link", a dialog from 768px and a bottom sheet on a phone. It warns "Shown
  only this once" and shows the link read-only, with Copy (which says
  "Copied"), "Add to calendar" (its `webcal:` address) and the steps for an
  iPhone and Android. Only Done closes it: not Escape, a click outside or a
  drag. After that the card says a link is active, never the link itself.
- **No expiry.** "Make a new link" ends the old one at once; "Turn off feed"
  ends it. An admin may end any member's link.
- It is ended at once when the member is removed, their calendar permission
  is set to none, or the calendar is switched off, and stays ended when access
  returns ([modules 0014](../modules/decisions/0014-member-change-hooks.md)).
  A disabled member's link answers 404 meanwhile.
- The answer carries an `ETag`, and `If-None-Match` gets 304. The file is the
  same bytes for the same data.
- The feed has no session, so it has its own limits, kept in memory: wrong
  links 20 a minute per IP, then that IP is blocked for 15 minutes; a valid
  link 60 fetches an hour, then 429 with `Retry-After`
  ([accounts 0022](../accounts-and-access/decisions/0022-ical-feed-rate-limit.md)).

## Outside calendars

From [0014](decisions/0014-outside-calendars.md). Its screens are
[on the web](#outside-calendars-on-the-web) and
[in the Android app](#outside-calendars-on-the-phone).

- A member with edit adds another service's calendar, such as a school's or
  public holidays, by its iCal link (`https://` or `webcal://`), with a name
  and a colour, shared with the family or private to them. A family has at
  most 20.
- **Seeing:** every member with view sees a shared one and its events; a
  private one only its owner, never a Parent or an admin. Each member may hide
  a calendar for themselves alone.
- **Its events are read-only and only shown:** no reminders, comments, search,
  links, sending to chat or place in a member's iCal feed. "Only events I take
  part in" leaves them out.
- **Range:** they show from 1 year back to 2 years ahead of today.
- **Asking for them:** `listCalendarOccurrences` leaves them out unless its
  optional parameter asks, as installed apps don't know their kind. Each
  carries its calendar's id.
- **Refreshing:** about once an hour, and with "Refresh now", at most 2 a
  minute and 10 an hour for each calendar. A failed refresh keeps the last
  good copy. The list gives when the calendar was last updated, an error code
  and how many events couldn't be read.
- **Limits:** a file of 5 MB, 5,000 events and 20,000 occurrences in the
  range. Over one, the refresh fails with that limit's error; nothing is cut
  off silently.
- **The link** is stored encrypted, never answered, not even to its owner, and
  never logged. Changing it means pasting a new one.
- **The home network** is out of reach unless an admin lists the host in
  `CALENDAR_HOME_NETWORK_HOSTS` ([installation](../installation/spec.md)).

| Action on an outside calendar | Shared | Private |
|---|---|---|
| See it, hide it for oneself | view | its owner |
| Change its name or colour, refresh it now | edit | its owner |
| Replace its link | its owner; a Parent or an admin once the owner has left | its owner |
| Remove it | its owner, a Parent or an admin | its owner |
| Share it with the family, for good | – | its owner |

Every change but hiding also needs edit. A removed member's private outside
calendars go with them and their shared ones stay.

### Outside calendars on the web

They follow the [approved mockup](outside-calendars-mockup.html). What a member
may not do isn't shown.

- **The list** is the first section of the calendar's settings, shared ones
  first. A row has the calendar's colour, name, whose it is or "Only you see
  it", "Hidden for you", when it was last updated, and how many events couldn't
  be read. Its ⋯ menu holds what the member may do. At 20 calendars a note
  takes the place of "Add a calendar".
- **A failed update** says in the row what went wrong and what mends it: "Replace
  the link" for a member who may, else whom to ask, or that it is tried again.
  It is a warning while the last good events still show, an error when there are
  none, and it stays while the next update runs.
- **Forms:** adding, editing and replacing the link are dialogs from 768px and
  sheets on a phone; removing and sharing ask first. The link is only in the open
  form: never in the address, a message or the query cache. Replacing it starts
  from an empty field. A refused link stays in the form to be corrected.
- **Its events** show in every view, the phone's month and its day list, and
  Today: outlined where a family event is filled, with the rss icon and the
  calendar's name, which screen readers read too. The phone's month marks them
  with a hollow square instead of a dot, and a phone's week shows only the
  title, outline and icon. An event whose calendar isn't known, as when the list didn't
  load, is outlined in grey as "Outside calendar".
- **One opens** in place, in a dialog or sheet that can only be read: its
  calendar, time, place and description. It has no address of its own.
- **Hiding:** a chip for each calendar, in the filters, hides or shows it for the
  member alone, on all their devices. It changes at once and goes back if the
  server refuses.
- **Only with "Everyone":** while members are picked, or "Only events I take part
  in" is on, outside events are left out, and the chips are disabled and say why.
- **Live:** a calendar changed or updated elsewhere changes on open screens. Screen
  readers are told only how an update the member asked for ended, not the hourly
  ones.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent starts with edit, a Child with view; an admin changes them per member, and a Parent a Child's.

The calendar departs from the default meaning of edit and delete
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)) as
[0006](decisions/0006-edit-and-delete.md) says. On a shared event:

| Action | Needs |
|---|---|
| Make, edit or move an event (one occurrence, this and the following ones, or the series); choose who takes part | edit |
| Comment (list, add) | view, and the event visible to the member |
| Set one's own reminders | view |
| Send an event to chat (also needs edit on chat) | view |
| Delete a comment | its author, a Parent or an admin |
| Delete an event | its owner, a Parent or an admin |

A private event is seen and changed only by its owner. A profile birthday is
changed only in the profile ([0001](decisions/0001-birthdays.md)). Only an
admin may end another member's feed link
([0003](decisions/0003-feed-secret-link.md)).

## On the phone

The mobile app's calendar behaves as the web's, with the same rules and
permissions, in the app's [new design](../mobile-app/design/new-design.html).

- **The Calendar tab** opens on the picked day's week, with a dot per member who
  has something on, over the agenda, which lists the picked day only and says when
  nothing is planned. The handle under the dates opens the month; Month, Week and Day are
  in the options too. A sideways swipe moves on, and pulling down loads the range
  again. The view, the day and the member filter are kept on the phone.
- **The week's blocks** show a short title over the faces of who takes part, or
  the title alone where the event is too short for both. Two side by side are
  too narrow for words, so they show initials or the outside calendar's icon.
- **The dock's field** finds events, asking the server for those the phone
  doesn't hold ([Search](#search)), and for those who may edit adds one, all day,
  on the picked day. Offline it is greyed and says to add when online.
- **Times** show in the phone's zone. When it differs from the family's, the
  options offer "Show family time", which shows and loads the views in the
  family's zone ([Time zones](#time-zones)).
- **Repeats** arrive worked out by the server
  ([0007](decisions/0007-recurrence-library.md)), so the phone holds no
  repeat rules of its own; the repeat panel only writes one.
- **An event** opens in the dock's panel; a place written as text opens the
  phone's maps app, and a place link opens the place on the app's own map. The
  form's place is one of the family's, an address found on the map or the words
  as written. A profile birthday opens the member's profile instead. A link to
  `/calendar/events/<id>?at=<occurrence>` opens the event's panel over the
  calendar.
- **New event and Edit** open the form in the dock's panel; a tapped empty hour
  starts it there. Editing or deleting a repeating event asks which events it
  applies to, as on the web.
- **Online only:** the occurrences stay in memory while the app runs, and
  changes others make arrive live.
- **Today** shows today's events and birthdays in the phone's zone and moves on
  at midnight ([Today card](#today-card)).
- **Birthdays** is its own screen, from Today's and the calendar's options: the
  next 12 months, by month. Its field finds one or, for those who may edit, adds
  one: the form asks only the name, the date and the year of birth, and makes a
  yearly all-day Birthday.
- **My reminders** on an event's panel says what the member gets, and picks up to
  3 of the choices for the event's kind, or none, or "Use my default", for every
  repeat. The new event form sets only its creator's own reminders. The defaults
  are on Calendar reminders, from the calendar's and the birthdays' options, and
  in Settings › Notifications.
- **Comments** open in a panel over the event's, with the same @mentions and
  delete rules as on the web; a profile birthday has none.
- **Phone calendar**, from the calendar's options, shows whether a feed link is
  on and when it was last read, never the link. A link just made shows once, in a
  panel only "I've saved the link" closes, to copy or to add to a calendar on the
  phone (`webcal:`); the phone then forgets it
  ([0003](decisions/0003-feed-secret-link.md)).

### Outside calendars on the phone

The rights, limits and refreshing are the server's
([Outside calendars](#outside-calendars)). What a member may not do isn't shown.

- **The list** is its own screen, from "Outside calendars" beside "Phone
  calendar" in the calendar's options, which says how many the member sees.
  With none to see and no right to add, the options leave the row out. Shared
  calendars come first, then the member's private ones under "Only you". A row
  shows the calendar's colour, its name, when it was last updated, and whether
  it is hidden. One that didn't update comes first in its section and says why.
- **Adding** opens a form from the dock's wide button: the name, the link, the
  colour and who sees it, the family or only the member. The first colour no
  other calendar uses is already picked. The form closes once the server takes
  the calendar, and its row shows that its events are on the way. Once the list
  holds 20, a field to find one takes the button's place.
- **One calendar** opens in the dock's panel, with "Show in my calendar", when
  it was updated, how many events couldn't be read, and what is wrong and what
  helps when it didn't update. Edit changes the name and the colour, and
  "Refresh now" is beside it. The options hold sharing with the family,
  replacing the link and removing the calendar. Sharing and removing ask first.
- **The link** is only in the open form. It is never cached, saved or logged, so
  it is gone once the form closes or Android closes the app. A refused link
  stays in the form to be corrected, and no message repeats it.
- **Its events** stand among the family's in the agenda, month, day, week and
  Today, outlined, with the rss icon and the calendar's name
  ([mobile-app 0032](../mobile-app/decisions/0032-outside-calendars-are-outlined.md)).
  One opens in a panel that can only be read: its time, place and description,
  and a row that opens its calendar. An event without a title shows "No title".
- **Only with "Everyone":** picking a member or "Only events I take part in"
  leaves outside events out, and the options say so. The dock's field doesn't
  find them.
- **Live:** a calendar added, changed, refreshed or removed elsewhere changes
  the list and the views by itself. Offline, both can be read but not changed.
