# Installation

How NotHomeAlone is installed, upgraded, backed up and removed on a home
server: an install script and a helper service like not-unreachable's.

- [spec.md](spec.md): what is known about installation.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): what the install runs.
- Reference: not-unreachable's `docs/install.md` and `docs/design/deployment.md`; the-office's `README.md` (direct and Compose installs).

## Open questions

- What do not-unreachable's install script and helper services do, and which parts carry over? (Research)
- What does NotHomeAlone's helper service do: updating from Settings, backups, anything else? (Grilling)
- Which systems are supported: Debian, Ubuntu, Fedora, RHEL; x86-64 and arm64 (such as a Raspberry Pi)? (Grilling)
- Is there a Docker Compose install too, as the-office has? (Grilling)
- How is it reached from outside the home: a reverse proxy with TLS as in not-unreachable, or something easier for a family? (Grilling)
- How is the first admin created on a fresh install? (Grilling, with [accounts-and-access](../accounts-and-access/README.md))
- How are backups made and restored, including shared files? (Grilling)
