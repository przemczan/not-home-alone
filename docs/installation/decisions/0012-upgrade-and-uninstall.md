# 0012: Upgrade with the same command or from Settings; uninstall keeps the data

The install command upgrades too, as does Settings through the helper.
`--uninstall` keeps config, key, data and user; `--purge` removes them after
the admin types `delete everything`.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable upgrades with the same one-liner, swapping a `current`
symlink atomically and keeping the previous release; its uninstall keeps data
unless purged ([install research](../research/not-unreachable-install.md#upgrade)).

## Decision

- **Upgrade:** the same one-liner, or Settings through the helper
  ([0005](0005-helper-service.md)). The release is unpacked beside the others,
  `current` is swapped atomically, the service restarts and migrates; config,
  key, data and the user are kept; units and rules are rewritten; the
  previous release is kept, older ones pruned. A failed update rolls back
  ([0006](0006-update-rollback-with-files.md)).
- **`--uninstall`:** removes the code, units, polkit rules, CLI and update
  state; keeps config, key, data and the user, and the unit's drop-ins, which
  grant the backup target and the files folder that data names (amended
  2026-12-20 with the files folder, [0008](../../architecture/decisions/0008-file-storage.md)).
- **`--purge`:** removes those too, after the admin types `delete everything`.
- Caddy, if the install set it up ([0010](0010-outside-access.md)), stays
  installed; only NotHomeAlone's own site file is removed.

## Reasons

- Proven in not-unreachable.
- Keeping data by default means a mistaken uninstall loses nothing.

## Alternatives rejected

- **Uninstall always removes data:** one wrong command loses a family's
  history.
