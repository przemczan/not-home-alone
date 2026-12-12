# 0010: Caddy on request for a family with a domain, Tailscale for one without

The app listens on 127.0.0.1 only. With `--with-caddy` and a domain the
installer sets up Caddy with automatic HTTPS; otherwise it prints proxy
examples, and the docs guide a family without a domain to Tailscale.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable installs no proxy: it listens on loopback and prints Caddy and
nginx examples ([install research](../research/not-unreachable-install.md#reverse-proxy-and-tls)).
A family may own no domain or open no ports. The web app is a PWA
([product 0011](../../product/decisions/0011-across-modules.md)), which needs
HTTPS away from localhost.

## Decision

- The app listens on `127.0.0.1` and trusts only loopback as a proxy.
- **`--with-caddy`**, opt-in and only with a domain: the installer installs
  Caddy from its official signed package repository, never a downloaded
  binary, and adds its own site file for the public address. It never edits
  other sites.
- **Without it:** the install prints the Caddy and nginx examples.
- **Without a domain:** the docs give a Tailscale guide.
- The container image listens the same way; its proxy is the admin's.

## Reasons

- Caddy gets real certificates with no manual steps, which the PWA needs.
- A signed package repository keeps Caddy updated with the system.
- Tailscale gives HTTPS and outside access with no domain or open ports.
- Touching only its own site file leaves other sites on the server alone.

## Alternatives rejected

- **Examples only, as in not-unreachable:** most families stop there.
- **TLS built into the app:** certificate renewal in the app, and a port
  below 1024 for an unprivileged service.
- **A tunnel only:** leaves out families who have a domain.
