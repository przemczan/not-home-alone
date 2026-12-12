# 0001: not-unreachable's systems plus 64-bit Raspberry Pi OS, x86-64 and arm64 only

The install script supports Debian, Ubuntu, Fedora, the RHEL family and 64-bit
Raspberry Pi OS, on x86-64 and arm64. 32-bit systems are refused.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable accepts Debian 12+, Ubuntu 24.04+, Fedora 40+ and RHEL,
AlmaLinux and Rocky 9+, on x86-64 and arm64, and CI installs on each
([install research](../research/not-unreachable-install.md#supported-systems-and-architectures)).
It refuses Raspberry Pi OS by its `ID`. NotHomeAlone's minimum server is a
64-bit Raspberry Pi 4 or 5 or an x86-64 box with 2 GB
([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).

## Decision

- **Systems:** Debian 12+, Ubuntu 24.04+, Fedora 40+, RHEL, AlmaLinux and
  Rocky 9+, and 64-bit Raspberry Pi OS.
- **Architectures:** x86-64 and arm64 only. 32-bit ARM and x86 are refused by
  the preflight.
- Any other system is refused by the install script; the container image
  ([0002](0002-install-methods.md)) runs wherever Docker runs on these
  architectures.

## Reasons

- The list is the one not-unreachable already proves in CI.
- Raspberry Pi OS is what most families put on a Pi, the target server.
- 32-bit is already ruled out by architecture 0001.

## Alternatives rejected

- **Debian family only:** leaves out Fedora and RHEL users for no saving; the
  script already handles dnf.
- **Any Linux that runs Docker, no list:** gives up the script's systemd
  hardening and updates from Settings.
