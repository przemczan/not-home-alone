# Modules

How NotHomeAlone's features are built as modules, how a module is switched on
or off for the whole instance, and the contract every module follows.

- [spec.md](spec.md): what is known about modules and switching them.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): where modules sit in the code.
- [accounts-and-access](../accounts-and-access/README.md): permissions a module declares.
- [the-office-code-architecture.md](../architecture/research/the-office-code-architecture.md#switching-modules-on-or-off): what the-office's module layout implies for switching modules on or off.
- Reference: the-office's `docs/spec/5.3-modules.md` and `apps/service/docs/module-template.md` (modules as bounded contexts).

## Open questions

- What shape does the module contract give each thing a module can bring ([product 0014](../product/decisions/0014-module-contract-needs.md)): routes, data, permissions, navigation, notifications, Today cards, settings, switches for its parts, search results, live update events, the mobile app's needs? (Grilling)
- Is a module a code module built into every release, or a plugin installed apart? (Grilling)
- What happens to a module's data when it is switched off: kept hidden, or removed, and after how long? (Grilling)
- Who may switch a module on or off, and does it need a restart? (Grilling)
- How does a link to another module's item work when that module is switched off, and may a module require another? Links are [decided](../product/decisions/0014-module-contract-needs.md). (Grilling)
- Does a member's "none" permission on a module ([product 0013](../product/decisions/0013-accounts-modules-platform-candidates.md)) also hide it from their navigation and Today screen? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- How does a module declare its permissions: only edit, view and none ([accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)), or finer actions of its own, and how are their role defaults declared? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- What do edit and delete mean for each module's own items, such as ticking off or removing a bought shopping item, and may a module share an item with chosen members ([accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md))? (Grilling, in each module's domain)
- How does a module keep a removed member's shared items under their name and delete their private ones ([accounts 0014](../accounts-and-access/decisions/0014-leaving-and-removing.md))? (Grilling)
- Does the module contract hold up in code: one sample module switched on and off end to end? (Prototype)
