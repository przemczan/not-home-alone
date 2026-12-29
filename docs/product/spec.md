# Product spec

NotHomeAlone is a self-hosted family hub, modelled on familyhub.pl, that a
family runs on its own server. This page holds what is decided; each fact links
its ADR.

## Vision

- A family shares its everyday life in one place: what to buy, what to
  remember, what to do, when things happen, and talking about it.
- It runs on the family's own server, installed with one script, so the data
  stays with them. Nothing goes to an outside service unless the family turns
  it on: an assistant, Home Assistant, a webhook or an AI provider
  ([0018](decisions/0018-outside-services-off-until-turned-on.md)).
- The model is [familyhub.pl](https://familyhub.pl): its modules and core
  flows, adapted to self-hosting, without copying its screens. A module keeps
  familyhub.pl's flow unless a stated reason changes it
  ([0015](decisions/0015-familyhub-as-the-model.md)). Which of its features
  are in, adapted or out is listed per module below.

## Instance and audience

- One instance serves one **family**; all data is keyed by family, so several
  families on one instance stay possible later
  ([0001](decisions/0001-one-family-per-instance.md)).
- Made for a family first; flatmates or a group of friends can use it as it is
  ([0002](decisions/0002-audience.md)).
- The family may have a **family name**, such as "Kowalscy", set by the first
  admin at set-up and changed by admins in Settings › Family. It shows in the
  app header, on the Today screen, on invitation and set-up link pages and in
  invitation emails, never on the sign-in page; without one the app shows
  "NotHomeAlone" ([0016](decisions/0016-family-name.md)); how those screens
  look is [design-system 0010](../design-system/decisions/0010-family-name-screens.md).

## Languages

- Polish and English at first, all UI text in translation files from the
  start. The instance has a default language set at install; each member may
  pick their own ([0003](decisions/0003-ui-languages.md)).

## Features

The initial features, each a [module](../modules/spec.md):

| Module | In short | Domain |
|---|---|---|
| Shopping list | Lists of items to buy, shared and updated live | [shopping-list](../shopping-list/spec.md) |
| Notes | Notes and checklists, private or shared with the family | [notes](../notes/spec.md) |
| Chat | Messages between members, with file and image sharing | [chat](../chat/spec.md) |
| Tasks | Chores and things to do, with points and rewards | [tasks](../tasks/spec.md) |
| Calendar | Events: what happens when | [calendar](../calendar/spec.md) |

What each module has now, later and never. Items marked *(adapted)* differ
from familyhub.pl; items with an app name come from that app. *Out* is a
familyhub.pl feature left out; *never* is another app's feature turned down.
The ADR holds the full list and the reasons.

**Shopping list** ([0006](decisions/0006-shopping-list-scope.md))

- Now: several lists with pins, archive and delete; quick add; items with
  quantity, unit, category and note; ticked off with who and when; send to
  chat; categories in shop order (Bring!); suggestions from history (Bring!);
  shopping mode (Cozi); offline in the shop.
- Later: item tiles, a "going shopping" heads-up, an activity log, an order
  per shop.

**Notes** ([0007](decisions/0007-notes-scope.md))

- Now: Markdown text notes (Nextcloud); checklists; folders, pins, archive
  and colours; each note private or shared with the family *(adapted)*; send
  to chat (shared notes).
- Later: photo, voice and drawing notes. Out: voice transcription.

**Chat** ([0008](decisions/0008-chat-scope.md))

- Now: a "General" conversation and rooms; photos and other files
  *(adapted)*; mentions, replies, reactions, editing and deleting, pins, who
  is typing; polls; send to chat from other modules.
- Later: chat about one event (TimeTree). Out: PIN encryption. Never:
  bridges to other chat apps.

**Tasks** ([0009](decisions/0009-tasks-scope.md))

- Now: tasks with category, priority, one assignee or anyone, due date;
  "My tasks", "All", "Completed"; comments; send to chat; recurring tasks
  *(adapted)*; chores approved by a parent, earning points that buy rewards.
- Later: streaks, levels, badges, leaderboard; chores by when last done
  (Grocy); natural-language dates (Todoist); tasks on the calendar
  (Nextcloud); smart lists (Microsoft To Do). Not planned: "Plan with AI",
  which privacy no longer rules out
  ([0018](decisions/0018-outside-services-off-until-turned-on.md)).

**Calendar** ([0010](decisions/0010-calendar-scope.md))

- Now: day, week, month and list views with a member filter; a colour per
  member (Cozi, FamilyWall); repeats with one, following or all changed;
  reminders by web push; birthdays; comments; send to chat; an iCal feed per
  member; subscribing to outside calendars.
- Later: surprise events, event memories, gift planning, CalDAV. Not planned:
  "Plan with AI", as for Tasks
  ([0018](decisions/0018-outside-services-off-until-turned-on.md)).

**Documents** ([0017](decisions/0017-documents-module.md)), added after the
initial five; its domain is [documents](../documents/spec.md)

- Now: the household's papers as photos or PDFs, with a category, a note and
  an expiry date; private, for the family or for chosen members; Renew with
  history; search; reminders; a Today card.
- Later: send to chat, expiry dates on the calendar, documents saved on the
  phone.

Across every module:

- Many members on one instance, with roles and permissions, including a
  permission per module and a child account without email
  ([accounts-and-access](../accounts-and-access/spec.md),
  [0013](decisions/0013-accounts-modules-platform-candidates.md)).
- The same sign-in providers and account options as not-unreachable, plus
  OIDC; sign-up closed, joining by invitation
  ([0013](decisions/0013-accounts-modules-platform-candidates.md)); how each
  works is in [accounts-and-access](../accounts-and-access/spec.md).
- Each module can be switched on or off for the whole instance
  ([modules](../modules/spec.md)); what a module can bring is in
  [0014](decisions/0014-module-contract-needs.md).
- A **Today** home screen, first in the phone's bottom bar
  ([design-system 0008](../design-system/decisions/0008-phone-navigation.md)); notifications in the app and by web push
  ([notifications](../notifications/spec.md)); offline for the shopping list
  only ([0011](decisions/0011-across-modules.md)).
- Changes show up live on every open screen
  ([live-updates](../live-updates/spec.md)).
- **Integrations**: a member's own assistant, Home Assistant,
  webhooks, and an AI provider for "Just say it", each off until the family turns
  it on ([integrations](../integrations/spec.md)).

## Later modules

Meals, Budget, Photos, Contacts, Kitchen screen, Location, Stock and Games
are planned as later modules; familyhub.pl's swipe game never
([0012](decisions/0012-later-modules.md)). Other later features: permissions
per device, switches for parts of a module, home-screen widgets, several
families on one instance; voice assistants never
([0013](decisions/0013-accounts-modules-platform-candidates.md)).

## Platforms

- First: a web app in the browser, installable on a phone or a computer from
  the browser ([0011](decisions/0011-across-modules.md)).
- Later: a native mobile app. It is out of scope now, but nothing in the
  design may block it ([architecture](../architecture/spec.md)).

## Out of scope

- Writing app code, until the spec and design are agreed.
- The native mobile app itself.
- familyhub.pl's ads, paid plans and limits, blog, public profile pages and
  admin panel for the site's owner ([0011](decisions/0011-across-modules.md)).

## Glossary

A seed, in the product's own words. Each term grows its full definition in its
domain's spec; this list links there.

| Term | Meaning |
|---|---|
| [**Instance**](../installation/spec.md) | One installation of NotHomeAlone on one server. |
| [**Family**](decisions/0001-one-family-per-instance.md) | The members of one instance. All data is keyed by family; an instance has one. |
| [**Family name**](decisions/0016-family-name.md) | The family's optional name, such as "Kowalscy", shown in the app. |
| [**Family settings**](../accounts-and-access/spec.md#family-settings) | Settings › Family: the family name and the family time zone, changed by admins. |
| [**Family time zone**](../accounts-and-access/decisions/0021-family-time-zone.md) | The family's one time zone, the default for events and tasks' due times. |
| [**Time zone (member's)**](../accounts-and-access/decisions/0025-member-time-zone.md) | The time zone a member may pick in their profile; without one, the family's. Quiet hours, task reminders and document reminders use it. |
| [**Member**](decisions/0004-the-word-member.md) | A person with an account on the instance, in the family. Polish UI: "osoba". Never "user". |
| [**Role**](../accounts-and-access/decisions/0009-roles.md) | What a member is in the family, Parent or Child, which sets what they may do and their starting module permissions. |
| [**Parent**](../accounts-and-access/decisions/0009-roles.md) | The role of an adult member; a flatmate or grandparent is a Parent too. Manages Children and approves chores. |
| [**Child**](../accounts-and-access/decisions/0009-roles.md) | The role of a child member, whose account a Parent manages. |
| [**Admin**](../accounts-and-access/decisions/0010-several-admins.md) | A mark on a Parent who runs the instance: members, invitations, sign-in providers, settings. Not a role. |
| [**Permission**](../accounts-and-access/spec.md#roles-and-permissions) | What a member may see or do. |
| [**Module permission**](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md) | Edit, view or none, for one member on one module. |
| [**Owner**](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md) | The member who made an item. |
| [**Private item**](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md) | An item only its owner sees, never a Parent or an admin. |
| [**Shared item**](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md) | An item every member with view on its module sees; a document may instead be shared with [chosen members](../documents/spec.md#who-sees-a-document). |
| [**Sign-in method**](../accounts-and-access/decisions/0001-sign-in-methods.md) | A way a member signs in: a linked SSO sign-in, a password or a passkey. |
| [**Invitation**](../accounts-and-access/decisions/0004-joining.md) | A single-use link an admin makes for someone to join. |
| [**Set-up link**](../accounts-and-access/decisions/0004-joining.md) | A one-time link where a member sets up a sign-in: printed by the installer for the first admin, or handed over in person to a member added directly. |
| [**Shared device**](../accounts-and-access/decisions/0007-shared-devices.md) | A device a member marks at sign-in as used by others, which gives a short session. |
| [**Member colour**](../accounts-and-access/decisions/0013-profile-and-avatar.md) | A member's own colour, used by the calendar and their avatar. |
| [**Audit log**](../accounts-and-access/decisions/0015-audit-log.md) | The record of security events that admins read. |
| [**Connection**](../integrations/spec.md#connections) | Anything outside NotHomeAlone that the family lets in or sends to: an assistant, an integration session, a webhook or the AI provider. |
| [**Assistant**](../integrations/assistants.md) | A member's own AI app, such as Claude, connected to act as that member in the modules they ticked. |
| [**Integration session**](../integrations/home-assistant.md) | A connection an admin makes for Home Assistant or a script, with a name, a token and permissions of its own. |
| [**Webhook**](../integrations/webhooks.md) | An address an admin chose, which the server tells about chosen events. |
| [**AI provider**](../integrations/ai-provider.md) | The AI service an admin connects, in the home or outside it. At most one. |
| [**Just say it**](../integrations/ai-provider.md#just-say-it) | Typing one sentence and confirming the event, shopping item and task suggested from it. |
| [**Home**](../integrations/home-assistant.md#home-or-away) | The one place of the family's marked as where it lives. Ends with places for connections. |
| [**Home or away**](../integrations/home-assistant.md#home-or-away) | Whether a member is at Home, told to connections only when that member chose it. Ends with places for connections. |
| [**Places for connections**](../integrations/home-assistant.md#places-for-connections) | The family's places a Parent ticked, so connections learn which of them a member is at when that member chose it. Decided, not built. |
| [**Module**](../modules/spec.md) | A feature that can be switched on or off for the whole instance. |
| [**Today**](decisions/0011-across-modules.md) | The home screen: what is on today across the modules. |
| [**Shopping list**](../shopping-list/spec.md) | The module for things to buy; also one named list in it. |
| [**Note**](../notes/spec.md) | A text note or checklist a member writes in the notes module. |
| [**Chat**](../chat/spec.md) | The module for messages between members. |
| [**Room**](decisions/0008-chat-scope.md) | A named conversation in chat, next to "General". |
| [**Family room**](../chat/decisions/0001-direct-messages-and-private-rooms.md) | A room seen by every member with view on chat. |
| [**Private room**](../chat/decisions/0001-direct-messages-and-private-rooms.md) | A room seen only by its chosen members. |
| [**Direct message**](../chat/decisions/0001-direct-messages-and-private-rooms.md) | A conversation between exactly two members. |
| [**Task**](../tasks/spec.md) | A thing to do, in the tasks module. |
| [**Points**](decisions/0009-tasks-scope.md) | What a member earns for an approved task, spent on rewards. |
| [**Reward**](decisions/0009-tasks-scope.md) | Something the family defines that a member buys with points. |
| [**Calendar**](decisions/0005-calendar-module-name.md) | The module for what happens when. Never "Events" as a module name. |
| [**Event**](../calendar/spec.md) | Something on the calendar. |
| [**Document**](../documents/spec.md) | A household paper kept in the Documents module: its files and, when it has one, the date it expires. Polish UI: "dokument". |
| [**Renew**](../documents/spec.md#renew-and-history) | Giving a document its new date and files; the old ones stay in its history. |
| [**Mail server**](../installation/decisions/0024-smtp-settings.md) | The SMTP server an admin sets in Admin Settings › Email, which NotHomeAlone sends email through. Without one, no email is sent. |
| [**Live update**](../live-updates/spec.md) | A change that reaches every open screen without a reload. |
