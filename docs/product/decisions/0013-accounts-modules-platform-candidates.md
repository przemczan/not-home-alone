# 0013: Accounts, modules and platform features from other apps

Which features from other apps for accounts, modules, installation and
platforms are adopted now, later or never. The domain Grillings named below
settle how each one works.

- **Status:** Amended by [0018](0018-outside-services-off-until-turned-on.md) (webhooks and Home Assistant are now designed, off until the family turns them on), 2026-12-26. Agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

The candidates are in the comparison, under
[accounts and access](../research/other-apps-comparison.md#accounts-and-access)
and [modules, installation and platforms](../research/other-apps-comparison.md#modules-installation-and-platforms).

## Decision

**Now**

- A child account without email, signing in with a username, with a password
  reset through a parent (FamilyWall, KitchenOwl).
- A permission per module: edit, view or none (Homechart).
- Sign-up closed: a member joins by invitation (KitchenOwl, Mealie).
- OIDC sign-in next to not-unreachable's providers (KitchenOwl, Mealie).
- One container, one secret, one volume as the install goal (KitchenOwl).

**Later**

- Permissions narrowed for one signed-in device, such as a kitchen tablet
  (Homechart); comes with the Kitchen screen ([0012](0012-later-modules.md)).
- Switches for parts of a module (Grocy).
- Outgoing webhooks and Home Assistant (Mealie, KitchenOwl).
- Home-screen widgets, with the native mobile app.
- Several families on one instance (Mealie, KitchenOwl), as
  [0001](0001-one-family-per-instance.md) keeps possible.

**Never**

- Voice assistants (Alexa, Google, Siri).

## Who settles how

- Accounts and permissions: [accounts-and-access](../../accounts-and-access/README.md).
- Module switches: [modules](../../modules/README.md).
- The install: [installation](../../installation/README.md).
- Webhooks and widgets: [architecture](../../architecture/README.md).

## Reasons

- A young child without email and a view-only module are everyday family
  needs, and both shape the account model, so they are decided now.
- Closed sign-up and OIDC are usual for a self-hosted app.
- A voice assistant needs a skill hosted in the vendor's cloud, which defeats
  a private server.

## Alternatives rejected

- **A child without email and permission per module later:** the account
  model would change under existing members.
