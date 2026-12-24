# Documents spec

Documents is a module for the household's papers: each document has files and,
when it has one, the date it expires. It is private until its owner shares it,
and the right members are reminded before the date. The tables, routes and
events are in [api.md](api.md).

## The module

It meets the [module contract](../modules/spec.md#the-module-contract), and is
switched on or off for the whole instance like the others
([product 0017](../product/decisions/0017-documents-module.md)).

| Contract part | Documents |
|---|---|
| Key and name | `documents`: "Documents", in Polish "Dokumenty" |
| `requires` | none |
| Role defaults | Parent edit, Child view |
| Routes and live events | [api.md](api.md) |
| Notification type | `document-expires` ([Reminders](#reminders)) |
| Today card | `expires-soon` ([Today card](#today-card)) |
| Search | documents, by title, category and note ([Finding a document](#finding-a-document)) |
| Link target, item action | none now; they come with sending a document to chat ([Later](#later)) |
| Settings, part switches | none |
| Member-removed handler | [When a member is removed](#when-a-member-is-removed) |
| Member change hooks | `memberTimeZonesChanged`, which re-times these members' reminders |
| Delete-data handler | deletes every document, its history and its files |

It needs a connection; nothing is kept on the phone
([product 0011](../product/decisions/0011-across-modules.md)).

## A document

| Field | Rule |
|---|---|
| Title | 1 to 200 characters, once trimmed |
| Category | exactly one of the [categories](#categories); Other unless picked |
| Files | 1 to 10 photos or PDFs, in the order the member puts them |
| Note | optional plain text, up to 5,000 characters |
| Expiry or renewal date | optional; a date with no time |

- **The date is the last day the document is valid.** It has expired from the
  next day. The app has one date for both meanings, expiry and renewal.
- **The owner** is the member who added it. It can't be given to someone else.
- **Two members editing at once:** a save, or a Renew, names the version it
  started from. If someone edited or renewed the document since, the server
  refuses it and the form offers the newer one, so nobody's change is lost
  without a word. Changing who sees it or its reminders makes no new version.

### Categories

Fixed; a family can't add, rename or hide one
([0003](decisions/0003-fixed-categories.md)):

| Key | English | Polish | For example |
|---|---|---|---|
| `warranties` | Warranties and receipts | Gwarancje i paragony | a washing machine's warranty and its receipt |
| `insurance` | Insurance | Ubezpieczenia | home, life or travel insurance |
| `car` | Car | Samochód | the inspection, the car's insurance, the registration |
| `home` | Home | Dom | the deed, the rental agreement, a boiler service |
| `identity` | Passports and IDs | Paszporty i dowody | passports, ID cards, driving licences |
| `health` | Health | Zdrowie | vaccinations, test results, prescriptions |
| `money` | Money and taxes | Finanse i podatki | tax returns, loans |
| `contracts` | Contracts | Umowy | internet, phone, energy |
| `school-and-work` | School and work | Szkoła i praca | certificates, employment contracts |
| `other` | Other | Inne | anything else |

### Files

From [0004](decisions/0004-photos-and-pdfs.md):

- **Photos:** JPEG, PNG, WebP, AVIF, GIF, TIFF and HEIC. The platform's media
  port prepares them as in chat: stored upright, without the place they were
  taken, a HEIC as a JPEG, each with a thumbnail and a display copy
  ([chat 0014](../chat/decisions/0014-images-and-video-as-built.md)).
- **PDFs** are kept exactly as sent, with whatever details they hold, and
  show as their name, size and a PDF icon.
- **Anything else is refused,** by what the file holds and not by its name:
  video, office files, a photo the server can't read. The form names the file
  and keeps the rest of what was typed.
- **Size:** the instance's limit per file, 100 MB unless an admin changed it,
  and the same free-space reserve as every upload
  ([chat 0003](../chat/decisions/0003-file-size-and-free-space-reserve.md)).
- **Opening:** a photo shows its display copy, a PDF opens in the browser's
  own viewer or the phone's PDF app, and either can be downloaded.
- **Changing files:** editing a document adds, removes or reorders its files.
  A file removed by an edit is deleted for good, and the app says so. To keep
  the old one, use Renew.

## Who sees a document

From [0001](decisions/0001-private-until-shared.md):

| It is | Who sees it |
|---|---|
| **Private**, as every new document | its owner alone, never a Parent or an admin |
| **Shared with the family** | every member with view on Documents, those who join later too |
| **Shared with chosen members** | its owner and the members they chose |

- **One rule everywhere.** It decides the list, search, the document, its
  files, thumbnails and history, the Today card, reminders, notifications and
  live updates. A document a member may not see answers as not found, so they
  can't tell it exists.
- **Choosing members:** any member with view or edit on Documents, one at
  least. A chosen member whose permission becomes none stays chosen but sees
  nothing, and sees the document again if the permission is raised.
- **The owner changes it at any time,** back to private too. Members who lose
  sight of it lose its files and history with it: an open screen closes with
  "This document is no longer shared with you", and their notifications about
  it go. A copy they already downloaded stays with them; the app can't take
  that back.
- **Everyone who sees a document sees who else does,** and who is reminded.
- **No notification is sent when a document is shared.**
- **What private doesn't cover.** An admin sees in Settings › Files how much
  space each member's files take, private ones included, never their names or
  titles. Whoever can read the server's disk or its backups can read the
  files there ([Gaps](#gaps-in-the-platform)).

## Renew and history

From [0005](decisions/0005-renew-keeps-history.md):

- **Renew** asks for the new date and 1 to 10 new files. The date must be
  later than the current one; a document without a date takes any. The title,
  category, note, sharing and reminder choices stay.
- **The old date and files become an earlier version** in the document's
  history, with who renewed it and when. Each earlier version's files open
  like the current ones.
- Whoever sees the document sees its whole history, newest first. It has no
  limit and is read-only. It goes only when the document does.
- Changing the date or files by editing makes no earlier version: editing
  corrects, Renew replaces.

## Finding a document

- **The list** is ordered by what expires next, in three groups:
  1. documents still valid or expired within the last month, the earliest
     date first;
  2. documents without a date, by title;
  3. documents that expired longer ago, the latest date first.
- **By category:** the list can show one category.
- **Search** covers the title, the category's name in the member's language,
  and the note. It compares words as the app's other searches do: each word
  typed is the start of a word, without case, accents or punctuation, so
  "ubez" finds "Ubezpieczenia". Every word must match, in any of the three. It
  doesn't read file names, what the files say, or history.

## Reminders

From [0006](decisions/0006-reminders.md):

- **When:** 1 month and 1 week before the date, unless changed on the
  document. The choices are on the day, 1 day, 3 days, 1 week, 2 weeks,
  1 month, 2 months, 3 months and 6 months before; up to 5, or none.
- **A month before** is the same day of the earlier month, or that month's
  last day when it has no such day: 31 March gives 28 February.
- **At 08:00 in the time zone of the member reminded:** their own, else the
  family's ([accounts 0025](../accounts-and-access/decisions/0025-member-time-zone.md)).
  The hour can't be changed. An hour the clocks skip or repeat is read as for
  [tasks](../tasks/decisions/0012-reminders-as-built.md#decision).
- **Who:** the owner, plus the members the owner picks from those who can see
  the document. The times are the document's, the same for all of them. A
  picked member who doesn't want them switches the notification type off in
  Account › Notifications.
- **When a picked member loses sight of the document** because of a change to
  who sees it, their pick ends in the same change. Their reminders and
  notifications about it are deleted, and sharing it with them again doesn't
  bring the pick back. When only their permission becomes none, the pick stays
  and nothing reaches them until it is raised.
- **Kept in step:** changing the date, title, reminders or who sees it,
  renewing and deleting all update the stored reminders in the same change. A
  new date also withdraws notifications already sent about the old one.
- **A moment already past is skipped.** With the usual reminders, a document
  added 3 days before its date reminds nobody; the Today card shows it at
  once. A document without a date reminds nobody either.
- **Delivery** is the platform's: the in-app list, push, email for a member
  who switched it on, and quiet hours
  ([notifications](../notifications/spec.md#reminders)).

**What it says:** the title, how long is left and the date, such as "Car
inspection expires in 1 week" and "On 12 May 2027". It never holds the
category, note, file names or who else sees the document, as it can show on a
locked phone or in an email. It opens the document.

## Expiring soon and expired

From [0007](decisions/0007-expires-soon-and-expired.md). "Today" is the day in
the member's own time zone, else the family's, as for reminders.

| State | When | Shows as |
|---|---|---|
| Expires soon | from 1 month before the date to the date itself | "Expires in 12 days", "Expires tomorrow", "Expires today" |
| Expired | after the date | "Expired on 12 May 2027", with Renew for whoever may |

An expired document stays until someone renews or deletes it. The reminder
choices don't change when "expires soon" starts.

### Today card

The card `expires-soon` ([modules](../modules/spec.md#today-cards)):

- **What it lists:** the documents the member can see that expire soon, and
  those that expired within the last month, the earliest date first. At most
  5, then "N more", which opens Documents.
- An expired document leaves the card when it is renewed or deleted, or a
  month after its date. It stays in the list.
- It reads one route, `listDocumentsExpiringSoon`, is kept current by the
  module's `liveQueries`, and moves on at midnight in that time zone. It has
  loading, empty and error states, in English and Polish.
- In the Android app a section takes the card's place.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md#amendment-2026-12-24-documents)):
a Parent starts with edit, a Child with view; an admin changes them per
member, and a Parent a Child's.

Every row needs the member to see the document. Departures from the
[default meaning of edit and delete](../modules/decisions/0011-edit-and-delete-default.md)
are in bold ([0002](decisions/0002-edit-renew-and-delete.md)):

| Action | Needs |
|---|---|
| See a document, its files and its history | view |
| Add a document | edit |
| Change its title, category, note, date or files | edit |
| Renew it | edit |
| **Change who sees it** | its owner, with edit |
| **Change its reminders and who is reminded** | its owner, with edit |
| Delete it, with its history and files | its owner, a Parent or an admin, with edit |

- With view, a member's own documents are read-only too, as in notes.
- A Parent or an admin can't delete a document they can't see.
- Deleting is final; there is no bin, and the app asks first. Older backups
  still hold the files until those backups are deleted.

## When a member is removed

By a Parent or an admin, or by leaving
([0008](decisions/0008-removed-owner.md)):

- **Their private documents** go, with their history and files.
- **Documents they shared** stay, under their name marked removed. Any member
  with edit who can see one **stands in for its owner**: changes who sees it
  and who is reminded, and deletes it. It can't be made private, as it has no
  owner to keep it for. When nobody who sees it has edit, nobody can do these
  until a Parent or an admin gives one of them edit.
- **Its reminders go on** to the picked members. If nobody is left picked,
  the removal picks every member with edit who can see it, or everyone who
  can see it when none has edit. This holds for a later removal too, while
  the document has no owner.
- **Documents shared with them** as a chosen member lose that member. With
  nobody left chosen, the document is private again; if its owner is removed
  too, it is deleted.

**Disabling a member** isn't removing them: their documents, sharing and picks
stay as they are, and they are still the owner. Their reminders reach only the
in-app list, to read once they are enabled again.

## Gaps in the platform

Documents uses the platform's storage port, uploads, media, backups, reminders
and notifications, and builds no second mechanism beside them. What they
don't cover, and what Documents does about it for now:

- **A reminder due while the server is off is lost.** The platform drops one
  that is over 15 minutes late
  ([notifications](../notifications/spec.md#reminders)). That suits an event;
  a reminder a month ahead would still be useful hours later. The Today card
  shows the document regardless. The fix belongs in the reminders port: let a
  type say how late it may be sent.
- **A reminder in quiet hours isn't pushed or emailed later**
  ([notifications](../notifications/spec.md#settings-and-quiet-hours)). Quiet
  hours are off unless a member sets them; one whose hours cover 08:00 finds
  the reminder only in the in-app list, and on the Today card once the
  document expires soon.
- **No picture of a PDF.** The media port makes copies of images and videos
  only, so a PDF shows an icon.
- **The media port can't be asked for photos only.** It strips a video before
  Documents can refuse it, and gives the same answer, `plain`, for a damaged
  photo, one it can't read without ffmpeg and a file that is no photo. The
  message is therefore the general "This file isn't a photo or PDF we can
  read".
- **Files aren't encrypted on the disk or in backups.** This holds for every
  module, but matters more for passports.
- **There is no search across modules yet.** Documents declares its results
  for it ([modules](../modules/spec.md#the-module-contract)); until it is
  built, members search inside Documents.

## Later

- Sending a document to chat, expiry dates on the calendar, and documents
  saved on the phone to open with no connection
  ([product 0017](../product/decisions/0017-documents-module.md)).
- A family's own categories ([0003](decisions/0003-fixed-categories.md)).
- Deleting one earlier version ([0005](decisions/0005-renew-keeps-history.md)).
