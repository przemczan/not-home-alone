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

- What does the module contract hold: routes, data, permissions, navigation entries, settings, live update events, the mobile app's needs? (Grilling)
- Is a module a code module built into every release, or a plugin installed apart? (Grilling)
- What happens to a module's data when it is switched off: kept hidden, or removed, and after how long? (Grilling)
- Who may switch a module on or off, and does it need a restart? (Grilling)
- Can modules depend on each other or link to each other's items, such as a task made from a chat message? (Grilling)
- Is there per-member or per-role visibility of modules, beyond the instance-wide switch? (Grilling)
- Does the module contract hold up in code: one sample module switched on and off end to end? (Prototype)
