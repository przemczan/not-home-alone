# 0002: An install script with systemd first, and one container image beside it

NotHomeAlone installs with a signed install script as a systemd service, the
primary method, or as one official container image with a Compose file.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable installs only with a script and systemd; the-office also has a
Docker Compose install, which updates through the Docker socket
([Compose research](../research/the-office-compose-install.md)). Product
[0013](../../product/decisions/0013-accounts-modules-platform-candidates.md)
sets the goal of one container, one secret and one volume.

## Decision

- **Install script (primary):** a signed one-liner that installs a hardened
  systemd service and the helper service ([0004](0004-install-script.md),
  [0005](0005-helper-service.md)).
- **Container image:** one image per release for `linux/amd64` and
  `linux/arm64`, with a Compose file: one container, one secret, one volume.
  It has no helper service.
- **Shared:** both methods use the same data layout, the same backup format
  and the same CLI commands (`setup-link`, `reset-admin`, `backup`,
  `restore`). In the container they run through
  `docker compose exec nothomealone nothomealone <command>`.
- **No updates from Settings in the container.** Settings shows "update by
  pulling the image" instead; the admin runs `docker compose pull` and
  `docker compose up -d`.

## Reasons

- The script gives a family on a Pi updates from Settings without handing the
  app the Docker socket, which is root on the host.
- The image meets product 0013's goal for people who already run Docker.
- One layout and one command set keep both methods one product to document
  and test, and a backup moves between them.

## Alternatives rejected

- **Script only:** drops product 0013's one-container goal.
- **Compose only, as the-office:** updating from Settings would need the
  Docker socket, and a family's Pi often has no Docker.
