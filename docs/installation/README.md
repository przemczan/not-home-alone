# Installation

How NotHomeAlone is installed, upgraded, backed up and removed on a home
server: an install script and a helper service like not-unreachable's.

- [spec.md](spec.md): what is known about installation.

## Decisions

None yet.

## Research

- [research/not-unreachable-install.md](research/not-unreachable-install.md): not-unreachable's install script step by step, from preflight to uninstall, marked for NotHomeAlone.
- [research/not-unreachable-helpers.md](research/not-unreachable-helpers.md): not-unreachable's mount, folder and update helpers and backup unit, how each is triggered and its privilege boundary, marked for NotHomeAlone.
- [research/the-office-compose-install.md](research/the-office-compose-install.md): the-office's Docker Compose install, set against not-unreachable's script.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): what the install runs.
- Reference: not-unreachable's `docs/install.md` and `docs/design/deployment.md`; the-office's `README.md` (direct and Compose installs).

## Open questions

- What does NotHomeAlone's helper service do: updating from Settings, backups, anything else? (Grilling)
- Which systems are supported: Debian, Ubuntu, Fedora, RHEL; x86-64 and arm64 (such as a Raspberry Pi)? (Grilling)
- Is there a Docker Compose install too, as the-office has? (Grilling)
- Does the install meet the goal of one container, one secret and one volume ([product 0013](../product/decisions/0013-accounts-modules-platform-candidates.md))? (Grilling)
- How does the install set the instance's default language ([product 0003](../product/decisions/0003-ui-languages.md))? (Grilling)
- How is it reached from outside the home: a reverse proxy with TLS as in not-unreachable, or something easier for a family? (Grilling)
- Which command prints a new set-up link for the first admin, and lets a locked-out only admin back in, and is it the install script's or the helper service's? The set-up link is [decided](../accounts-and-access/decisions/0005-first-admin.md). (Grilling)
- How are backups made and restored, including shared files? (Grilling)
- Do backups leave the server (another disk, a NAS, a cloud), given that not-unreachable's stay on the same disk? (Grilling)
- Does an update's rollback restore uploaded files as well as the database? (Grilling)
- Which Raspberry Pi systems pass the preflight: Raspberry Pi OS's `/etc/os-release` ID, and 32-bit Pis, which not-unreachable refuses? (Research)
- Is a Node already on the server at another major version replaced, or refused as not-unreachable does? (Grilling)
- Who signs NotHomeAlone's releases, and where are its signing keys kept? (Grilling)
