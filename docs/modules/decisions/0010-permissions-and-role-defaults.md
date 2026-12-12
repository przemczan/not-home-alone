# 0010: Modules use only edit, view and none, with a default per role

A module maps each of its actions onto edit, view or none and declares a
default per role. Admins change it per member.

- **Status:** agreed, 2026-12-12, in [Grilling: module contract and switching modules on or off](/tasks/0045fe92-cfde-47fd-abb1-c0e552ceff76).

## Context

A member's permission per module starts from their role's defaults
([accounts 0009](../../accounts-and-access/decisions/0009-roles.md),
[accounts 0011](../../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
Role-only actions, such as approving a chore, are in the
[role table](../../accounts-and-access/spec.md#roles-and-permissions). Every
route declares an access level
([architecture 0006](../../architecture/decisions/0006-api-shape-and-versioning.md)).

## Decision

- A module has **no permissions of its own**: each of its actions, and so
  each of its routes' access levels, needs view or edit.
- Its definition ([0001](0001-module-definition.md)) declares the **default
  permission for each role**, Parent and Child.
- Admins change a member's permission per module; a member's permission
  starts from their role's default.
- Actions only some roles may do, such as approving a chore, stay in the
  role table, not in module permissions.

## Reasons

- Keeps accounts 0011's one rule and one permission screen per member.
- The role table already covers what differs by role.

## Alternatives rejected

- **Finer actions per module (such as "approve" or "tick off"), each with
  role defaults:** a permission screen per module, and the same rule
  answered differently in each one.
