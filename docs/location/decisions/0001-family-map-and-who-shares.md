# 0001: One family map; Children share with every Parent, Parents choose for themselves

Every member sees, on one map, everyone who shares with them. A Child shares
with every Parent until a Parent hands them control of their own location
([0002](0002-child-control-and-consent.md)). A Parent shares only with the
members they choose. The module permission decides who shares and who sees.

- **Status:** agreed, 2026-12-19, with the user, in [Grilling: who shares with whom, and consent for older children](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).

## Context

The Idea asks for two things: Parents want to know where their children are,
and an older child may not want to be tracked
([Idea](/work/ideas?idea=4652d79c-789a-45c0-8c3b-ae613225b214)). The research
compared four models, from "Parents decide" to "everyone chooses for
themselves" ([sharing and consent](../research/sharing-and-consent.md#options)).

Every member is a Parent or a Child, and a flatmate or grandparent is a Parent
([accounts 0009](../../accounts-and-access/decisions/0009-roles.md)). A
module's permission is edit, view or none per member, with a default per role
([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)),
and any Parent sets a Child's ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
That permission says who uses the module, not whose location they see, so
Location needs its own rule for that.

## Decision

- **The model is research Option 3:** a per-Child setting hands a Child
  control of their own location when the Parents decide. The setting and what
  it changes are in [0002](0002-child-control-and-consent.md).
- **One family map.** Each member sees, on one map, every member who shares
  with them. There is no separate view per role.
- **A Child without control:**
  - always shares with every Parent;
  - chooses, per other Child, whether to share with them as well;
  - sees every Parent who chooses to share with them.
- **A Parent's own sharing:**
  - each Parent chooses, per member (Parent or Child), whom they share with;
  - off by default: a Parent shares with nobody until they choose to;
  - a Parent may pause for a set time or stop; the members they shared with
    see "Paused until …" or "Not sharing";
  - nobody else, Parent or admin, turns a Parent's sharing on.
- **Module permissions:**
  - **edit:** the member shares their own location, by the rules above, and
    sees the map;
  - **view:** the member sees the map of those who share with them, but never
    shares their own location;
  - **none:** the module is hidden and nothing is shared
    ([modules 0009](../../modules/decisions/0009-none-hides-the-module.md)).
  - So a Parent stops a Child's sharing by setting the Child's Location
    permission to view or none. The role defaults are left to
    [Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c).

- **Added 2026-12-19:** a Child without control shares with no other Child
  until they choose to. Answered by the CTO in Auto mode on [Location: complete spec and build plan](/tasks/5b201a92-bcdd-461e-86bd-896a35b4b139).

## Reasons

- Option 3 answers both halves of the Idea: Parents' certainty while a Child
  is young, and a say that grows with each Child, without a Teen role.
- One map with one rule ("you see whoever shares with you") covers Parents
  seeing Children, Parents seeing each other and Children seeing Parents.
- Between adults, sharing must be each person's own choice: tracking an adult
  without consent can amount to stalking, and no app studied lets one adult
  turn on another's sharing
  ([legal summary](../research/sharing-and-consent.md#what-it-means-for-a-self-hosted-family-app)).
- Mapping sharing onto edit and watching onto view keeps the module within
  modules 0010's three levels, with no permissions of its own.

## Alternatives rejected

- **Option 1, Parents decide for every Child forever:** no answer for an
  older child but switching the module off for them.
- **Option 2, every Child may pause and any Parent may end it:** a young
  Child and a teen get the same freedom, and an override at will makes the
  pause hollow.
- **Option 4, everyone chooses for themselves:** gives Parents of a young
  Child no certainty, the reason the module exists.
- **Parents see Children only, no map between members:** Parents sharing
  with each other would need a second rule.
- **Children always share with every other Child:** siblings seeing each
  other is the Child's own choice.
- **Parents share with each other by default:** a flatmate or grandparent
  would share without having chosen to.
