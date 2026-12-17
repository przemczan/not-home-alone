# 0017: Links between modules as built

A module that stores a link to another module's item asks the platform how it
shows, and the target module answers through its one `linkTarget`. This
records [0008](0008-links-between-modules.md) as built, and where it departs
from it.

- **Status:** agreed, 2026-12-16, with the CTO, in [Links between modules: link targets and how a link shows](/tasks/0213520a-e563-47dd-837f-3aaae59979c3).

## Context

[0008](0008-links-between-modules.md) decided that a link holds the target
module's key and the item's id, that the target module resolves it, and that
it shows as a plain label when the module is off or the member can't see the
item. [0001](0001-module-definition.md) and the
[spec](../spec.md#the-module-contract) put "link targets" in the module
definition, and [0013](0013-module-contract-as-built.md) left `linkTargets`
typed and empty. Chat is the first module to store links, in the next Task, so
the targets and how a link shows come first.

## Decision

**Stored** (`packages/contracts/src/links.ts`). A `StoredLink`
(`storedLinkSchema`) is `{ module, itemId }`: the target module's key and the
item's id, 1 to 64 characters. It never holds a title or an address.

**Resolved** (`resolvedLinkSchema`, `ResolvedLink`), told apart by `state`:

- `available`: `module`, `itemId`, `title` (at most 200 characters, empty when
  the item has none) and `path`;
- `switched-off`: `module` only;
- `not-available`: `module` only.

The last two carry no title and no id, so nothing of an item the member can't
open reaches them.

**A path of this app only.** `path` passes `linkPathSchema` (`isAppPath`): it
starts with `/` but not `//` or `/\`, has no scheme, no tab and no line break,
and is at most 2,048 characters. A link never leads to another host.

**The target** (`apps/server/src/platform/modules/module-definition.ts`). A
module whose items others link to fills `ModuleDefinition.linkTarget`, a
`ModuleLinkTarget` with one call: `resolve({ familyId, member, itemId })`,
which answers `{ title, path }`, or nothing when the item is gone or the
member may not see it by the module's own rule. The platform asks it only
while the module is on and the member's permission on it isn't none.

**The port.** `ModulePlatform.links` is a `ModuleLinks` with one call,
`resolve(member, link)`, which answers the `ResolvedLink`. It is how a module
that stores links reaches another module's item without importing it: a
module imports no other module
([0008](0008-links-between-modules.md),
[architecture 0004](../../architecture/decisions/0004-module-layers.md):
`module-boundaries`, and `web-layers` on the web). `resolve` is synchronous and
takes no `tx`. It reads through the one shared SQLite connection, so it sees
the caller's open transaction. An async adapter would break this.

**The resolver** (`apps/server/src/platform/modules/module-links.ts`,
`ModuleLinkResolver`), built by `createModulesPlatform`, checks in the route
gate's order ([0013](0013-module-contract-as-built.md)):

1. **Target:** an unknown module, or one with no `linkTarget`:
   `not-available`.
2. **Switch:** the module is off: `switched-off`. Which modules are off is no
   secret, so this comes before the member's permission.
3. **Permission:** the member has none on the module: `not-available`. The
   module is never asked.
4. **Item:** `linkTarget.resolve` answers nothing: `not-available`.
5. Otherwise `available`, with the title cut to 200 characters and the path.

A path that isn't a path of this app throws: it is a mistake in the module's
code, not something a member did.

**Resolved on every read, never stored.** Switching a module off, or deleting
an item, changes nothing stored. Switched back on, every link to the module
works again.

**Each module's target:**

- **Shopping list:** a list the member sees, shared or their own private one,
  archived ones too. The title is the list's name; the path
  `/shopping-list/<id>`.
- **Notes:** shared notes only. A private note is `not-available` to everyone,
  its owner included: a link to it would be one the family can't open, and a
  note made private again stops resolving at once. The title is the note's
  title; without one, the first line of its text that isn't empty, with
  leading Markdown marks trimmed; else empty. The path is `/notes/<id>`.
- **Tasks:** a task the member sees, done ones too. The title is the task's;
  the path `/tasks/<id>`.
- **Calendar:** an event or a repeating series the member sees, by its event
  id. A link names the series, never one occurrence: the id survives a "this
  and following" split, as the original keeps it, and an occurrence moved,
  changed or deleted. The path `/calendar/events/<id>` opens its first
  occurrence. A profile birthday's id is no link target: it isn't one of the
  calendar's events and has no screen of its own.
- **Chat and Rewards** declare no link target.

No module stores links yet; chat is first, in the next Task.

**Shown** (`packages/design-system/src/components/ItemLink`). `ItemLink`
shows an `available` link as a chip, like `MessageAttachment`'s file chip: an
icon tile, the title or "Untitled", the module's name under it and a chevron,
the whole chip one link. `renderLink` hands it to the router's link, as
`Tabs` does. `switched-off` shows the `power` icon and "*Module* is switched
off"; `not-available` the `lock` icon and "Not available". Both are muted
plain text with a dashed border, with no title, no link and nothing to focus.

On the web, `ModuleLink({ link })` (`apps/web/src/shell/module-link.tsx`) maps
a `ResolvedLink` to `ItemLink`, with the texts translated and the router's
`Link`, and checks the path again. `useModuleLinkLabel` gives the same link as
one line of text, for reply quotes and the pin bar in the next Task. The new
text is `common:links.untitled`.

### Departures from 0008 and 0001

1. **One `linkTarget` per module, not a list of `linkTargets` with a kind.**
   [0008](0008-links-between-modules.md) and
   [0001](0001-module-definition.md) speak of link targets, and
   [0013](0013-module-contract-as-built.md) typed a list. A stored link holds
   only the module's key and the item's id, so two kinds of target in one
   module couldn't be told apart.
2. **The switch is checked before the permission.** 0008 doesn't order them.
   As built, a member with none on a switched-off module sees "*Module* is
   switched off", as the route gate answers 404 `module-switched-off` before
   it checks permission ([0013](0013-module-contract-as-built.md)).

## Reasons

- Resolving on every read keeps 0008's promise: nothing stored changes, so
  nothing breaks for good.
- The module that owns an item decides who sees it, by the same rule as its
  own screen, so no private item leaks through a link.
- A member with none never reaches the module's code, as with its routes.
- One port keeps modules apart: a module that stores links never imports the
  module it links to.
- A synchronous call on the shared connection lets a module resolve links
  inside its own transaction, with no `tx` to pass along.
- Checking the path on the server and again on the web means a module's
  mistake can't send a member to another host.

## Alternatives rejected

- **Storing the title and address with the link:** they go stale, and a
  private item's title would stay where others can read it.
- **A list of link targets with a kind:** a stored link would need the kind
  too, for no module that has two kinds of item to link to.
- **Linking to one occurrence of a repeating event:** an occurrence moved,
  changed or deleted, or a split, would leave the link "Not available".
- **Resolving private notes for their owner:** a link in a shared place would
  open for one member and not the others, and they couldn't tell why.
- **An async port that takes a `tx`:** every caller would pass its
  transaction along, and a slip would read outside it.
