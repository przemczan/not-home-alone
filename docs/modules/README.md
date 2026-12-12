# Modules

How NotHomeAlone's features are built as modules, how a module is switched on
or off for the whole instance, and the contract every module follows.

- [spec.md](spec.md): the module contract and the rules for switching a module.

## Decisions

- [0001-module-definition.md](decisions/0001-module-definition.md): one typed module definition per module, plus a web surface.
- [0002-built-in-modules.md](decisions/0002-built-in-modules.md): modules are built into every release; no plugins.
- [0003-switching-at-run-time.md](decisions/0003-switching-at-run-time.md): switched at run time without a restart; what an off module does.
- [0004-who-switches.md](decisions/0004-who-switches.md): only admins switch, with a recent sign-in, audited.
- [0005-modules-on-in-a-new-instance.md](decisions/0005-modules-on-in-a-new-instance.md): every module is on in a new instance.
- [0006-data-of-a-switched-off-module.md](decisions/0006-data-of-a-switched-off-module.md): data kept until an admin deletes it.
- [0007-no-module-dependencies.md](decisions/0007-no-module-dependencies.md): no module requires another.
- [0008-links-between-modules.md](decisions/0008-links-between-modules.md): links resolved by the target module, kept across switches.
- [0009-none-hides-the-module.md](decisions/0009-none-hides-the-module.md): "none" hides the module from that member everywhere.
- [0010-permissions-and-role-defaults.md](decisions/0010-permissions-and-role-defaults.md): only edit, view and none, with a default per role.
- [0011-edit-and-delete-default.md](decisions/0011-edit-and-delete-default.md): default meaning of edit and delete; modules state departures.
- [0012-removed-member-handler.md](decisions/0012-removed-member-handler.md): each module handles a removed member's items.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): where modules sit in the code.
- [accounts-and-access](../accounts-and-access/README.md): roles, module permissions and item ownership.
- [the-office-code-architecture.md](../architecture/research/the-office-code-architecture.md#switching-modules-on-or-off): what the-office's module layout implies for switching modules on or off.
- Reference: the-office's `docs/spec/5.3-modules.md` and `apps/service/docs/module-template.md` (modules as bounded contexts).

## Open questions

None yet.

## Handed to the build

This Prototype question needs code, so it left Open questions: the user
decided it becomes the first Task of the first build Initiative, with code
that stays, not a throwaway prototype. It is part 1 of the
[build plan](../build-plan.md#1-walking-skeleton), the walking skeleton, which
writes the contract as built as a modules ADR.

- Does the module contract hold up in code: one sample module switched on and off end to end? (Prototype)
