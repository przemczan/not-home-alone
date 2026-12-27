# 0015: familyhub.pl's modules and core flows, adapted to self-hosting

NotHomeAlone keeps familyhub.pl's modules and core flows, adapted to a family's
own server; its shared-service, ad and AI parts are left out, and its screens
are not copied one by one.

- **Status:** Amended by [0018](0018-outside-services-off-until-turned-on.md) (AI is allowed once the family turns it on), 2026-12-26. Agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

The spec called NotHomeAlone a clone of familyhub.pl and left open how close
a copy it is ([spec](../spec.md#vision)). The module scopes
([0006](0006-shopping-list-scope.md) to [0011](0011-across-modules.md)) already
keep familyhub.pl's core flows, adapt some (shared notes, files in chat,
recurring tasks) and leave out ads, paid plans, AI and PIN encryption. Each
module's own Grilling still decides details the ADRs don't name.

## Decision

- NotHomeAlone has familyhub.pl's modules and core flows, adapted to
  self-hosting.
- **The default for every later module Grilling:** use familyhub.pl's flow,
  unless there is a stated reason to change it. The reason is written in that
  domain's ADR.
- familyhub.pl's screens are not copied one by one; NotHomeAlone's screens
  follow its own [design system](../../design-system/README.md).
- Its shared-service parts (a member in several families with a family
  switcher, plans, limits, ads, the blog, the site owner's admin panel) and
  its AI features are left out ([0001](0001-one-family-per-instance.md),
  [0011](0011-across-modules.md)). Several families on one instance stays a
  later feature ([0013](0013-accounts-modules-platform-candidates.md)).

## Reasons

- familyhub.pl's flows are proven, and cover what a family needs.
- One default spares each module Grilling from asking the same question again,
  while a stated reason still allows a change.
- Its commercial parts and its AI features do not fit a family's own server.

## Alternatives rejected

- **A clone screen by screen:** ties NotHomeAlone to another product's
  screens and its commercial parts.
- **familyhub.pl as a module list only:** throws away proven flows and
  makes every module Grilling start from nothing.
- **No general rule:** every module Grilling would ask the same question again.
