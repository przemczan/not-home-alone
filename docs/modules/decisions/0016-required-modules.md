# 0016: A module may require another; switching one off switches off those that need it

A module may declare the modules it requires. It can't be switched on while
one of them is off, and switching one of them off switches it off too, in the
same transaction. The cascade is never silent.

- **Status:** agreed, 2026-12-15, with the user and the CTO, in the Rewards
  module task. Supersedes [0007](0007-no-module-dependencies.md).

## Context

[0007](0007-no-module-dependencies.md) said no module requires another. Rewards
and points, built inside Tasks ([tasks 0004](../../tasks/decisions/0004-rewards.md),
[0011](../../tasks/decisions/0011-approval-and-points-as-built.md)), are to
become their own module, `rewards`, which a family can switch off on its own.
Points are earned only by doing tasks, so Rewards has no use while Tasks is
off. 0007 rejected required modules with a cascade because "one switch
silently hides features the family still uses".

## Decision

- **Declared on the definition.** A module definition may have `requires`: the
  keys of the modules it needs (`ModuleDefinition.requires`). None by default.
- **The registry checks it at start-up:** every required key is a registered
  module, and no module requires itself, directly or through others (no
  cycles). A failed check stops the server.
- **Switching on is refused while a required module is off:** 409
  `module-requires-module`, whose `reasons` are the required keys that are
  off.
- **Switching off cascades.** Switching a module off also switches off every
  module that needs it, transitively, in the same transaction. Each module
  switched off has its `accessLost` hook called
  ([0014](0014-member-change-hooks.md)), its own audit log row and its own
  live `module-switched` event.
- **Switching on never cascades.** Switching a module back on switches no
  other on: turning Tasks on leaves Rewards off until an admin switches it on.
- **Clients see it:** each entry of `GET /api/v1/modules` carries
  `requires: string[]`.
- **First use:** Rewards requires Tasks (`requires: ["tasks"]`)
  ([rewards](../../rewards/spec.md)).
- **In Settings › Modules:**
  - switching off a module that others need opens a confirm dialog that names
    every module that will go off with it;
  - while a required module is off, the switch of a module that needs it is
    disabled and says what it needs, such as "Needs Tasks".
- Parts of a module that need another, with no `requires`, are still hidden
  while that one is off, as before.

## The answer to 0007's objection

0007's objection was that a cascade silently hides features. **The cascade is
never silent.** Before it happens, the admin sees a confirm dialog naming
every module that will go off. When it happens, each module switched gets its
own audit row, so the log shows each one by name, and its own live event, so
every open screen drops it at once. Afterwards the switch that went off says
why it can't come back on ("Needs Tasks"). Nothing is deleted: switched back
on, a module shows its data as it was ([0006](0006-data-of-a-switched-off-module.md)).

## Reasons

- A family that doesn't want points can switch Rewards off and keep Tasks.
- A Rewards module that stayed on with Tasks off would show points that can't
  be earned; hiding it part by part, as 0007 would, means every Rewards screen
  checking Tasks.
- Refusing to switch on, and never cascading on, keeps every switch on a
  decision an admin made.
- One transaction means no family is ever left with Rewards on and Tasks off.

## Alternatives rejected

- **Keep 0007; Rewards hides itself while Tasks is off:** the same hiding as a
  cascade, but without a switch that shows it, an audit row or a live event.
- **Refuse switching a required module off while a module needing it is on:**
  the admin has to work out the order of switches, as 0007 said.
- **Switching a module on also switches on what it requires:** one switch
  would turn on a module the admin switched off on purpose.
- **Rewards stays a part of Tasks with a part switch:** part switches come
  later ([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)),
  and Rewards has its own screens, permissions and notifications, like a
  module.
