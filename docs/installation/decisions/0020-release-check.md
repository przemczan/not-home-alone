# 0020: The app checks for a new release every 6 hours, as not-unreachable

The app asks GitHub for the latest release shortly after it starts and then
every 6 hours, sending nothing about the server. `UPDATE_CHECK=false` turns
the check off.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

Settings › Updates shows the latest release ([0014](0014-updates-screen.md)).
A Node security release means a new NotHomeAlone release
([0003](0003-bundled-node.md)). not-unreachable asks GitHub's latest-release
API every 6 hours, with no identifying data, and has an off switch for
servers that must not reach GitHub (its `docs/design/deployment.md`,
"Updating from Settings").

## Decision

- **The request:** GitHub's latest-release API for the repository, with fixed
  headers and no version, instance ID, cookie or token. The answer is
  checked and kept in the database.
- **When:** 1 to 5 minutes after start, if the kept answer is older than 6
  hours; then every 6 hours ± 30 minutes.
- **Check now:** once a minute at most, 10 times an hour for the instance.
- **A failed check** keeps the last good answer, and Settings shows when the
  check failed.
- **Off switch:** `UPDATE_CHECK=false` stops every request to GitHub, under
  both install methods. Nothing can then be installed from Settings.
- **In the container** the check works the same; Settings shows pulling the
  image instead of Install ([0014](0014-updates-screen.md)).

## Reasons

- Proven in not-unreachable. A security release reaches Settings within
  hours.
- Four small requests a day cost nothing, and GitHub sees no more than it
  does for a download.

## Alternatives rejected

- **Once a day:** a security release waits up to a day to be seen.
- **Check now only:** an admin rarely looks, so releases go unseen.
