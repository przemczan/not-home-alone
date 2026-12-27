# Product

What NotHomeAlone is, who it is for, which features it has and the words it
uses. Every other domain builds on this one.

- [spec.md](spec.md): vision, the model, the feature list and the glossary.

## Decisions

- [0001-one-family-per-instance.md](decisions/0001-one-family-per-instance.md): one family per instance, data keyed by family so several can come later.
- [0002-audience.md](decisions/0002-audience.md): families first, open to any small household.
- [0003-ui-languages.md](decisions/0003-ui-languages.md): Polish and English, translations built in, language chosen per member.
- [0004-the-word-member.md](decisions/0004-the-word-member.md): a person is a "member", "osoba" in the Polish UI.
- [0005-calendar-module-name.md](decisions/0005-calendar-module-name.md): the module is "Calendar"; its items are events.
- [0006-shopping-list-scope.md](decisions/0006-shopping-list-scope.md): shopping list features now, later and never.
- [0007-notes-scope.md](decisions/0007-notes-scope.md): notes features now, later and never.
- [0008-chat-scope.md](decisions/0008-chat-scope.md): chat features now, later and never.
- [0009-tasks-scope.md](decisions/0009-tasks-scope.md): tasks features now, later and never.
- [0010-calendar-scope.md](decisions/0010-calendar-scope.md): calendar features now, later and never.
- [0011-across-modules.md](decisions/0011-across-modules.md): Today screen, notifications, app install, offline for the shopping list.
- [0012-later-modules.md](decisions/0012-later-modules.md): modules planned for later, and the one never planned.
- [0013-accounts-modules-platform-candidates.md](decisions/0013-accounts-modules-platform-candidates.md): accounts, modules and platform features from other apps.
- [0014-module-contract-needs.md](decisions/0014-module-contract-needs.md): what a module must be able to bring.
- [0015-familyhub-as-the-model.md](decisions/0015-familyhub-as-the-model.md): familyhub.pl's modules and core flows, adapted; its flow is the default unless a reason changes it.
- [0016-family-name.md](decisions/0016-family-name.md): an optional family name, set by admins, never on the sign-in page.
- [0017-documents-module.md](decisions/0017-documents-module.md): Documents joins the modules: its features now and later.
- [0018-outside-services-off-until-turned-on.md](decisions/0018-outside-services-off-until-turned-on.md): nothing goes to an outside service unless the family turns it on; replaces "AI is out".

## Research

- [familyhub-overview.md](research/familyhub-overview.md): familyhub.pl's family and account model, platforms, languages, pricing and features beyond the initial five.
- [familyhub-shopping-list.md](research/familyhub-shopping-list.md): familyhub.pl's shopping lists: screens, flows, fields, sharing, notifications.
- [familyhub-notes.md](research/familyhub-notes.md): familyhub.pl's private notes: text, checklist, voice, photo and drawing notes in folders.
- [familyhub-chat.md](research/familyhub-chat.md): familyhub.pl's family chat: rooms, photos, replies, reactions, pins, encryption.
- [familyhub-tasks.md](research/familyhub-tasks.md): familyhub.pl's tasks: chores, approval, points and rewards.
- [familyhub-calendar.md](research/familyhub-calendar.md): familyhub.pl's calendar (NotHomeAlone's events): repeats, reminders, surprises, gift planning.
- [other-apps-hosted.md](research/other-apps-hosted.md): Cozi, FamilyWall and TimeTree, with OurHome, Picniic and Maple gone or closing.
- [other-apps-focused.md](research/other-apps-focused.md): Bring! and AnyList for the shopping list, Todoist and Microsoft To Do for tasks.
- [other-apps-self-hosted.md](research/other-apps-self-hosted.md): Grocy, KitchenOwl, Mealie, Nextcloud's family apps and Homechart.
- [other-apps-comparison.md](research/other-apps-comparison.md): feature-by-app table and candidate features to adopt, each tied to a module.

## Links

- [Docs index](../README.md)
- [modules](../modules/README.md): how each feature is packaged.
- Feature domains: [shopping-list](../shopping-list/README.md), [notes](../notes/README.md), [chat](../chat/README.md), [tasks](../tasks/README.md), [calendar](../calendar/README.md), [documents](../documents/README.md).

## Open questions

None.
