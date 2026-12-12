# Other family-organizer apps: comparison and candidates

Which features twelve hosted, focused and self-hosted apps have, and a list of
candidate features NotHomeAlone could adopt, each tied to a module.
Facts and candidates only, as seen on 2026-12-12; what NotHomeAlone adopts is for "Grilling: product scope".

## How to read this

- Every cell comes from the app's research note, which holds the source link
  for each fact: [hosted](other-apps-hosted.md), [focused](other-apps-focused.md),
  [self-hosted](other-apps-self-hosted.md). familyhub.pl has its own notes
  ([overview](familyhub-overview.md)) and is left out here.
- **Y** has it, **P** partial or paid-only, **N** doesn't, **?** not found in
  the public sources read (not proof that it is missing).
- Left out of the table: OurHome and Picniic (gone from the app stores) and
  Maple (closing on 2026-12-31); see the [hosted note](other-apps-hosted.md).
- Homechart was added to the self-hosted list: a self-hostable household
  organizer covering most of the five modules.

## Feature by app

Apps: [Cozi](other-apps-hosted.md#cozi), [FamilyWall](other-apps-hosted.md#familywall) (FW),
[TimeTree](other-apps-hosted.md#timetree) (TT), [Bring!](other-apps-focused.md#bring-shopping-list),
[AnyList](other-apps-focused.md#anylist-shopping-list) (AL), [Todoist](other-apps-focused.md#todoist-shared-projects) (TD),
[Microsoft To Do](other-apps-focused.md#microsoft-to-do-shared-lists) (MTD), [Grocy](other-apps-self-hosted.md#grocy),
[KitchenOwl](other-apps-self-hosted.md#kitchenowl) (KO), [Mealie](other-apps-self-hosted.md#mealie),
[Nextcloud](other-apps-self-hosted.md#nextcloud-calendar-deck-talk-notes-contacts-cookbook) (NC),
[Homechart](other-apps-self-hosted.md#homechart-added) (HC).

| Feature | Cozi | FW | TT | Bring! | AL | TD | MTD | Grocy | KO | Mealie | NC | HC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Shopping list:** several lists | Y | Y | ? | Y | Y | N | N | Y | ? | Y | N | Y |
| Categories in shop order | ? | ? | ? | Y | Y | N | N | Y | Y | Y | N | Y |
| Icon or tile per item | ? | ? | ? | Y | P | N | N | ? | Y | ? | N | ? |
| Suggestions from history | ? | ? | ? | Y | Y | N | N | ? | ? | ? | N | ? |
| Recipe ingredients to list | Y | P | N | Y | Y | N | N | Y | Y | Y | ? | ? |
| **Notes** (P: only on an item or task) | ? | ? | Y | P | P | P | P | ? | N | N | Y | Y |
| **Chat** | ? | Y | P | P | N | P | N | N | N | N | Y | N |
| **Tasks:** assignees | ? | Y | ? | N | N | Y | Y | Y | N | N | ? | ? |
| Recurring tasks | Y | ? | ? | N | N | Y | Y | ? | N | N | ? | Y |
| Chores with points or rewards | P | P | N | N | N | N | N | P | N | N | N | Y |
| **Calendar:** shared calendar | Y | Y | Y | N | N | N | N | Y | N | P | Y | Y |
| Colour per member | Y | Y | P | N | N | N | N | ? | N | ? | ? | ? |
| Reminders (event or task) | Y | Y | Y | N | N | Y | Y | ? | N | P | Y | Y |
| External calendar sync or feed | Y | P | Y | N | P | P | P | P | N | P | Y | Y |
| **Beyond:** meal planning | P | P | N | N | P | N | N | Y | Y | Y | N | Y |
| Recipes | Y | Y | N | Y | Y | N | N | Y | Y | Y | Y | Y |
| Budget or expenses | N | P | N | N | P | N | N | P | Y | N | N | Y |
| Location | N | P | N | ? | P | P | N | N | N | N | ? | ? |
| Photos or albums | N | Y | Y | P | P | P | P | ? | ? | P | ? | ? |
| Contacts | N | Y | N | N | N | N | N | N | N | N | Y | Y |
| Birthdays | P | ? | ? | N | N | N | N | ? | N | N | Y | ? |
| Home-screen widgets | ? | Y | Y | Y | Y | ? | ? | ? | ? | ? | ? | ? |
| Voice assistant | P | ? | ? | P | Y | ? | ? | ? | ? | ? | ? | ? |
| **Accounts:** child without email | P | Y | ? | ? | ? | ? | ? | ? | Y | ? | ? | ? |
| Roles | N | P | P | ? | ? | P | ? | P | P | Y | Y | Y |
| Offline | ? | Y | ? | ? | ? | ? | ? | N | P | ? | ? | ? |
| Price or licence | Free + paid | Free + paid | Free + paid | Free + paid | Free + paid | Free + paid | ? | MIT | AGPL-3.0 | AGPL-3.0 | AGPL | Proprietary, free plan + paid |

## Candidate features to adopt

One line each: the feature, its module (existing, or a possible new one in
*italics*), the apps that have it, and why it fits or might not fit a
self-hosted family hub. ★ marks a standout UX pattern.

### Shopping list

- ★ **Item tiles**: an icon per item, picked with the category as the item is typed. [shopping-list](../../shopping-list/README.md). Bring!, KitchenOwl. Fast to scan and tick on a phone; needs an icon set and an item catalogue in each UI language.
- **Categories in shop order**, optionally per shop. [shopping-list](../../shopping-list/README.md). Bring!, AnyList, Grocy, KitchenOwl, Mealie, Homechart. Saves walking in the shop; an order per shop adds setup few families do.
- **Suggestions from recent and favourite items.** [shopping-list](../../shopping-list/README.md). Bring!, AnyList. Built from the instance's own history, so no outside catalogue or service.
- ★ **"Going shopping" heads-up** to the list's members, answered with an emoji. [shopping-list](../../shopping-list/README.md) with [chat](../../chat/README.md). Bring!. Small, uses notifications the app needs anyway.
- **Activity log** of who added or bought what. [shopping-list](../../shopping-list/README.md). Bring!. Comes almost free with [live updates](../../live-updates/README.md); could serve every module.
- **Shopping mode**: ticked items drop to the bottom, new ones stand out. [shopping-list](../../shopping-list/README.md). Cozi (paid). Cheap; matters most while items arrive live from home.
- **Offline in the shop.** [shopping-list](../../shopping-list/README.md). FamilyWall, KitchenOwl (partial); Grocy has none. A shop often has poor signal; offline sync is costly to build.

### Notes

- **Markdown notes with categories and favourites.** [notes](../../notes/README.md). Nextcloud Notes. Plain and portable, saved as files.
- **Undated memos shared with the group.** [notes](../../notes/README.md). TimeTree. Fits family notes such as Wi-Fi passwords or door codes, next to the calendar.

### Chat

- ★ **Chat about one event**, kept with it. [chat](../../chat/README.md) with [calendar](../../calendar/README.md). TimeTree, Nextcloud (Talk room per event). Keeps plans next to the event; needs modules to link to each other ([modules](../../modules/README.md)).
- **Bridge to other chat apps.** [chat](../../chat/README.md). Nextcloud Talk (Matterbridge). Of little use to a family that chats in NotHomeAlone.

### Tasks

- ★ **Natural-language due dates and repeats** ("every 2 weeks", "every!" to repeat from completion). [tasks](../../tasks/README.md). Todoist. Very quick to type; parsing it in Polish and English is real work.
- **Smart lists**: "My Day", "Assigned to me", "Planned". [tasks](../../tasks/README.md). Microsoft To Do. A cheap view over task data that already exists.
- **Chores tracked by when last done**, not by a fixed date. [tasks](../../tasks/README.md). Grocy. Fits chores such as "water the plants" that have no due date.
- **Chores with points and rewards.** [tasks](../../tasks/README.md). Homechart; Cozi and FamilyWall have plain chore lists only. Already an open question for tasks.
- **Tasks with a due date shown on the calendar.** [tasks](../../tasks/README.md) with [calendar](../../calendar/README.md). Nextcloud (Deck cards in Calendar). Already an open question for tasks.

### Calendar

- ★ **Colour per member**, with a filter for one member's day. [calendar](../../calendar/README.md). Cozi, FamilyWall. The best-known family calendar pattern; colours need to stay readable in both themes ([design-system](../../design-system/README.md)).
- **Calendar feed and sync**: an iCal export link with a secret, subscriptions to outside calendars, CalDAV. [calendar](../../calendar/README.md). Cozi, TimeTree, Grocy, Mealie, Nextcloud, Homechart. Lets members see family events in the phone's own calendar; CalDAV is the heavy end of it.
- **Reminders by web push and email.** [calendar](../../calendar/README.md). Nextcloud; Cozi (more reminders on the paid plan). Matches the open question on reminders.
- **Birthdays**, kept and recalled each year. [calendar](../../calendar/README.md). Cozi (paid), Nextcloud (from Contacts). A family staple; could be a kind of event rather than its own feature.

### Accounts and access

- **Child account without email**, signing in with a username. [accounts-and-access](../../accounts-and-access/README.md). FamilyWall, KitchenOwl. Fits young children; needs a password reset that goes through a parent.
- ★ **Permission per module (edit, view, none)**, narrowed again for one signed-in device, such as a kitchen tablet. [accounts-and-access](../../accounts-and-access/README.md). Homechart. Fits a shared wall screen; adds to the permission model.
- **OIDC sign-in, sign-up closed by default.** [accounts-and-access](../../accounts-and-access/README.md). KitchenOwl, Mealie. Usual for self-hosted apps; check against not-unreachable's sign-in providers.
- **Several households on one instance.** [accounts-and-access](../../accounts-and-access/README.md). Mealie, KitchenOwl. Matches the product question on one or several families per instance.

### Modules, installation and platforms

- **Switches for parts of a module** as well as whole modules. [modules](../../modules/README.md). Grocy (feature flags with sub-flags), KitchenOwl (per household), Nextcloud (apps). Confirms the module idea; sub-switches and switches per family are the new parts.
- **One container, one secret, one volume.** [installation](../../installation/README.md). KitchenOwl. Simple to install and back up.
- **Outgoing notifiers and webhooks** (Apprise), Home Assistant integration. [architecture](../../architecture/README.md). Mealie, KitchenOwl. Self-hosting families often run Home Assistant; an outside surface to keep stable.
- **Home-screen widgets.** Later mobile app ([architecture](../../architecture/README.md)). FamilyWall, TimeTree, Bring!, AnyList. Needs the native app.
- **Voice assistants** (Alexa, Google, Siri). Later mobile app. Cozi (Alexa, US only), AnyList, Bring! (partial). Needs a skill hosted in the vendor's cloud; a poor fit for a private server.

### Possible new modules

- **Meals: recipes and a meal plan that fills the shopping list.** *Meals*. Cozi, FamilyWall, AnyList, Grocy, KitchenOwl, Mealie, Homechart. The most common feature beyond the five; large, and self-hosted apps such as Mealie already cover it.
- **Household expenses with balances.** *Budget*. KitchenOwl, Homechart, FamilyWall (paid). familyhub.pl has it switched off; sensitive data needs tight permissions.
- **Shared photo albums.** *Photos*. FamilyWall, TimeTree. Shares file storage with chat; storage size grows fast.
- **Contacts directory** (doctor, school, babysitter). *Contacts*. FamilyWall, Nextcloud, Homechart. Small and useful; CardDAV sync would be extra.
- **Location sharing.** *Location*. FamilyWall (paid). Needs the native app and background location; a privacy weight.
- **Stock at home**, with best-before dates and barcodes. *Stock*. Grocy, Homechart. Far from familyhub.pl's shape; Grocy covers it.
- **Kitchen screen**: a dashboard for a wall tablet. *Dashboard*. Grocy, Homechart. Pairs with the per-device permission above.
