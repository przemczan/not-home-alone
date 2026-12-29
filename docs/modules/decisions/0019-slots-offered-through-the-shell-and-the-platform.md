# 0019: Slots offered through the shell and the platform

A module may offer a capability that another module uses, such as chat taking
a post or Location picking a place. The offering module fills a slot, and the
shell (web and Android) or the platform (server) routes it. The two modules
never import each other.

- **Status:** agreed, 2026-12-20, with the CTO, in [14.9 Location: check-ins and links with Chat and Calendar](/tasks/b3ba93e2-7768-4368-8456-3cb25feeb39d).

## Context

[0007](0007-no-module-dependencies.md), [0017](0017-links-as-built.md) and
[0018](0018-item-actions-through-the-shell.md) keep modules apart: a module
imports no other module
([architecture 0004](../../architecture/decisions/0004-module-layers.md):
`module-boundaries` on the server, `web-layers` on the web). Two things in
Location need another module all the same:

- A member may post a check-in to the family chat
  ([location 0008](../../location/decisions/0008-first-version-and-later.md)).
  Location must not import chat, and the post must work while chat is on and
  fail cleanly while it is off.
- A Calendar event's place may be one of the family's places. Calendar must not
  import Location, and the form keeps its text field while Location is off.

0018 solved this for actions on items. These two are a post and a picker, so
they get their own slots.

## Decision

**A slot is filled by one module and used through the shell or the platform.**
The using module names neither the filling module nor its parts.

### The server: `familyPost`

- **The slot** (`apps/server/src/platform/modules/module-definition.ts`). A
  module that takes posts from others fills `ModuleDefinition.familyPost`, a
  `ModuleFamilyPostTarget`: `needs` (the permission the author must hold on it)
  and `post(post)`, which answers a `FamilyPosted`. A `FamilyPost` is
  `familyId`, `author`, `postedByModule` (the posting module's own key), `text`
  and an optional `link` (a `StoredLink`). Chat
  fills it with `needs: "edit"` (`apps/server/src/modules/chat/chat.module.ts`),
  and `PostToGeneral` posts the message to the family's General as its author,
  by the rules of a post of their own.
- **The port.** `ModulePlatform.familyPosts` is a `ModuleFamilyPosts` with
  `refusal(member)` and `post(post)`. Its name never names chat, and the caller
  never learns which conversation was used. `ModuleFamilyPoster`
  (`apps/server/src/platform/modules/module-family-posts.ts`) is built by the
  platform.
- **Checked before anything is sent**, in the route gate's order
  ([0013](0013-module-contract-as-built.md)): no module fills the slot or it is
  switched off: `switched-off`; the author's permission on it is below `needs`:
  `permission-too-low`. Location checks `refusal` first, so a check-in refused
  sends no notification. It answers 409 `module-switched-off` and 403
  `module-permission-too-low`. It is a 409 because the check-in's own route is
  on: only the chat it asked to post to isn't.
- **One transaction.** `post` runs on the shared connection inside the caller's
  transaction, as the link resolver does
  ([0017](0017-links-as-built.md)), so the post and the check-in's notification
  commit or roll back together. A refusal found after the check, such as a
  switch flipped in between, throws `FamilyPostRefused`, and Location answers
  it as above.
- **After the commit.** What can't be taken back waits in
  `FamilyPosted.afterCommit`: chat's live event and its push. Only the caller
  knows when its transaction commits, so the caller runs it after. It never
  rejects.
- **General is made when missing.** `PostToGeneral` makes the family's General
  first, as listing the conversations does, so a check-in works before anyone
  has opened chat.
- **The language** is the author's: `ModuleMember.language` is the member's
  language, or the instance's default while they chose none, for text a module
  writes in their name.
- **What is linked.** Only a family place is ever linked, as a `StoredLink` to
  Location, and never a member's own position
  ([location 0008](../../location/decisions/0008-first-version-and-later.md)).
  A check-in away from every place says "near …", and one with no name says
  nothing of where. No coordinates go in the text.

### The web and Android: `placePicker`

- **The slot** (`apps/web/src/shell/surfaces.ts`). `WebSurface.placePicker` is
  a `PlacePickerSlot`: `needs` and a `Picker`. The picker gets
  `PlacePickerProps`: `value` (a `StoredLink` or null), `onChange`, an `id` and
  `disabled`. Location fills it with `needs: "view"`
  (`apps/web/src/surfaces/location/place-picker.tsx`), a select of the family's
  places.
- **The shell routes it.** `usePlacePicker`
  (`apps/web/src/shell/place-picker/use-place-picker.ts`) gives a form the
  first picker whose module is open to the member with `needs`
  (`moduleOpenWith`), else nothing.
- **Calendar asks the shell for it** and gets a `StoredLink` back, so another
  module could fill the slot later. It never imports Location.
- **Android** has the same slot: `ModuleEntry.placePicker`, a `PlacePickerSlot`
  (`modules/PlacePickerSlot.kt`) routed by the shell's `PlacePicker`
  (`shell/placepicker/PlacePicker.kt`) and filled by Location
  (`location/places/PlacePicker.kt`). `found` answers what typed words find: the
  family's places, as links, and addresses on the map, as text. The shell's
  `placePanel` draws them in the dock.

### Android: `memberMessage`

A person's screen can offer to write to them without its module knowing chat.
`ModuleEntry.memberMessage` is a `MemberMessageSlot`
(`modules/MemberMessageSlot.kt`): `needs`, and `routeTo(memberId)`, which makes
the conversation when there is none and gives the route of its screen. Chat
fills it with `needs: Edit`. The shell's `MemberMessageRouter`
(`shell/membermessage/MemberMessage.kt`) gives the first one open to the
member, and Location's screen of one person uses it. The web has no such
screen, so it has no slot yet.

### Android: `childSettings`

A Child's page can hold what a Parent sets for them in a module without naming
it. `ModuleEntry.childSettings` is a `ChildSettingsSlot`
(`modules/ChildSettingsSlot.kt`): `needs`, and `settingsOf(childId, name)`,
which gives the rows and how to load them again. Location filled it with
whether connections may know when the Child is home, until
[integrations 0008](../../integrations/decisions/0008-places-for-connections.md)
ended that; no module fills it until its new choice comes to the app. The shell's
`ChildSettingsRouter` (`shell/childsettings/ChildSettings.kt`) gives the page
the first one open to the Parent.

### Android: `SuggestionSlot`

"Just say it" on Today suggests things of several modules without naming them.
A `SuggestionSlot` (`modules/SuggestionSlot.kt`) takes a suggestion of its
module's own kind and gives a `SuggestedThing`: how its row reads, the panel
that changes it, and adding it. Shopping list, Calendar and Tasks each bind one
in Koin rather than on `ModuleEntry`, as a slot needs its module's repositories.
Today gets them through `SuggestionSlots`. No slot checks a permission, since
the server suggests only what the member may add.

### Calendar stores the link

- **Stored** is `placeLink`, a nullable `StoredLink`, and never the place's
  title ([0017](0017-links-as-built.md)). It is **resolved on every read** for
  the member asking, so a place renamed, deleted or switched off shows as it
  now is.
- **A place and a place link together** are refused: 400 `validation-failed`.
  A link the member can't open as `available` is 400 `validation-failed` with
  the reason `link-not-available`. Only a link newly set is checked, so an
  event whose place is gone can still be changed in its other fields
  (`apps/server/src/modules/calendar/application/place-link.ts`).
- **The iCal feed** writes `LOCATION` from the link's title, resolved for the
  feed's member when the feed is read, and leaves it out when the link isn't
  available to them
  ([calendar spec](../../calendar/spec.md#the-ical-feed)).

## Reasons

- Chat and Location can each be built, switched off or left out without the
  other, as in 0008, and the layers check keeps forbidding the import.
- A caller that names no module leaves room for another module to take the
  post or fill the picker later.
- One transaction means a check-in is never half sent: a post that fails takes
  the notification with it, and the push goes out only once both are stored.
- Checking before sending gives the member a clear refusal instead of a
  notification with no post.
- A link resolved on read follows 0017: nothing stale, and nothing of a place
  the member can't open reaches the event or the feed.

## Alternatives rejected

- **Location importing chat's code or API:** it would depend on chat, and a
  check-in could not be built or tested without it.
- **The platform posting to chat for Location:** the platform would know chat's
  conversations and its rules for who may post.
- **A post that is sent first and a notification second, outside one
  transaction:** a failure between them leaves one without the other.
- **Storing the place's name in the event:** it goes stale when the place is
  renamed, and a place the member can't open would stay readable in the event
  and the feed ([0017](0017-links-as-built.md)).
- **Calendar importing Location's picker:** Calendar would depend on Location
  and could not keep its text field alone while Location is off.
