# 0012: Modules planned for later

Which new modules beyond the initial five are expected later, and which are
never planned. The module contract has to hold them
([0014](0014-module-contract-needs.md)).

- **Status:** agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl has games, and finances, location, stories and a swipe game
switched off ([overview](../research/familyhub-overview.md#features-outside-the-initial-five)).
The other apps suggest meals, budget, photos, contacts, location, stock and a
kitchen dashboard ([comparison](../research/other-apps-comparison.md#possible-new-modules)).

## Decision

**Later**, each as its own module, none planned in detail yet:

- **Meals:** recipes and a meal plan that fills the shopping list.
- **Budget:** household expenses with balances; covers familyhub.pl's
  finances and money for gift planning.
- **Photos:** shared albums; covers familyhub.pl's stories.
- **Contacts:** a directory of the family's doctor, school, babysitter.
- **Kitchen screen:** a home dashboard for a wall tablet.
- **Location:** sharing where members are.
- **Stock:** what is at home, with best-before dates.
- **Games:** familyhub.pl's family games (chess, Battleship, Categories).

**Never**

- familyhub.pl's swipe game.

## Reasons

- Each module on the later list was wanted, so the module contract and the
  data model must not block it.
- The swipe game is far from what a family hub is for.

## Alternatives rejected

- **Location, stock and games never:** they were kept as later, though
  location needs the native mobile app and stock overlaps Grocy.
- **Any of these now:** each is large; the five initial modules come first.
