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
- [0007-no-module-dependencies.md](decisions/0007-no-module-dependencies.md): no module requires another. Superseded by 0016.
- [0008-links-between-modules.md](decisions/0008-links-between-modules.md): links resolved by the target module, kept across switches.
- [0009-none-hides-the-module.md](decisions/0009-none-hides-the-module.md): "none" hides the module from that member everywhere.
- [0010-permissions-and-role-defaults.md](decisions/0010-permissions-and-role-defaults.md): only edit, view and none, with a default per role.
- [0011-edit-and-delete-default.md](decisions/0011-edit-and-delete-default.md): default meaning of edit and delete; modules state departures.
- [0012-removed-member-handler.md](decisions/0012-removed-member-handler.md): each module handles a removed member's items.
- [0013-module-contract-as-built.md](decisions/0013-module-contract-as-built.md): the contract as the walking skeleton built it, and where it departs from the spec.
- [0014-member-change-hooks.md](decisions/0014-member-change-hooks.md): modules hear of member changes through one hook per kind of change.
- [0015-secret-link-access.md](decisions/0015-secret-link-access.md): a module GET may be opened by a secret in its link, with no session.
- [0016-required-modules.md](decisions/0016-required-modules.md): a module may require another; switching one off switches off those that need it, never silently.
- [0017-links-as-built.md](decisions/0017-links-as-built.md): links between modules as built: one link target per module, resolved on every read.
- [0018-item-actions-through-the-shell.md](decisions/0018-item-actions-through-the-shell.md): a module offers an action on other modules' items through the web surface's `itemAction`; the shell only routes it.
- [0019-slots-offered-through-the-shell-and-the-platform.md](decisions/0019-slots-offered-through-the-shell-and-the-platform.md): a module offers a capability as a slot another fills: `familyPost` on the server, `placePicker` on the web and Android; the platform or the shell routes it.
- [0020-new-event-through-the-shell.md](decisions/0020-new-event-through-the-shell.md): Calendar offers its new event form, filled in, through the web surface's `newEvent`; the title travels in the history state, never in the address.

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

None now. The Prototype question, whether the module contract holds up in
code with one module switched on and off end to end, is answered by
[0013](decisions/0013-module-contract-as-built.md).
