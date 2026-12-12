# 0014: Settings › Updates shows the release, the check and each step of an install

Admins see the version running, the latest release and the last update's
result. They install a newer release from Settings, step by step, or get the
commands their install method needs.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

The script install updates from Settings through the helper service
([0005](0005-helper-service.md)). The container updates by pulling the image
([0002](0002-install-methods.md)). not-unreachable's **Settings → Updates**
shows the version running, the latest release, the last check, **Check now**
and the last result, then each step of an install (its
`docs/design/deployment.md`, "Updating from Settings"). Admin changes need a
recent sign-in ([accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md)),
and settings changes go to the audit log
([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md)).
The components come from the [design system](../../design-system/research/not-unreachable-design-system.md#components).

## Decision

**Settings › Updates**, for admins, is one screen for both install methods.
Only its action differs.

- **A Card with a DescriptionList:** the version running; the latest release,
  with a link to its notes; when the app last checked, and a failed check
  with when it failed ([0020](0020-release-check.md)); a **Check now** Button.
- **The last update's result** as a Badge: succeeded, rolled back or failed.
- **Script install, updating from Settings on:** a newer release that can be
  installed gets an **Install update** Button. It needs a recent sign-in
  ([accounts 0008](../../accounts-and-access/decisions/0008-session-lifetimes.md)),
  not a prompt of its own. A ProgressBar then shows each step: downloading,
  checking, backing up, installing, restarting. The screen waits for the
  health check, then shows the result.
- **Script install, updating from Settings off:** CopyFields with
  `sudo nothomealone update-from-ui on` and the one-liner.
- **Container:** an Alert, "Update by pulling the image", with CopyFields for
  `docker compose pull` and `docker compose up -d`.
- **Interrupted update:** an Alert with a CopyField for
  `sudo nothomealone update-recover`.
- **Audit log:** every install request and its result.

> The password and second-factor prompt is the same re-authentication
> accounts and access already uses for sensitive admin actions. Link to it;
> don't define a new one. (the answerer)

## Reasons

- It is not-unreachable's proven screen, built from our components.
- One screen for both methods. The admin sees only the action that works on
  their server.
- Showing each step makes the restart, when the app briefly goes away, part
  of the flow rather than an error.

## Alternatives rejected

- **Version and latest release only, with commands to copy and no progress:**
  drops updating from Settings, the reason the helper service exists.
