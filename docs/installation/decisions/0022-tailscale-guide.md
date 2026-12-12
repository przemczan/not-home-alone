# 0022: The Tailscale guide uses `tailscale serve` with Tailscale's own certificate

A family without a domain reaches the app through Tailscale. `tailscale serve`
gives the server a real HTTPS address on the family's tailnet, which meets the
PWA's need. Funnel, which opens the server to the internet, is left out.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

The app listens on `127.0.0.1`, and the docs guide a family without a domain
to Tailscale ([0010](0010-outside-access.md)). The PWA needs HTTPS away from
localhost. Tailscale's sources:

- [`tailscale serve`](https://tailscale.com/kb/1312/serve) proxies
  `https://<machine>.<tailnet>.ts.net` to a local port.
- [HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates)
  for ts.net names come from Let's Encrypt. Their keys stay on the machine,
  and the names are logged publicly in Certificate Transparency.
- The [Personal plan](https://tailscale.com/docs/account/manage-plans/free-plans-discounts)
  is free for 6 users, and [sharing a machine](https://tailscale.com/blog/tailscale-sharing-friends-family)
  with another tailnet is free.

## Decision

The guide is one page in the user docs. It covers:

- **On the server:** install Tailscale, turn on MagicDNS and HTTPS
  certificates in the tailnet, and run `tailscale serve --bg <app port>`.
  That serves `https://<machine>.<tailnet>.ts.net` to the app on
  `127.0.0.1`, with a Let's Encrypt certificate Tailscale gets and renews.
- **The certificate is real,** trusted by every browser, so the PWA installs
  and its service worker runs.
- **Each member:** installs Tailscale on their phone. Either the server is
  shared to the member's own tailnet (free), or the member joins the
  family's tailnet (6 free users).
- **A warning:** the machine name appears in public certificate logs, so it
  shouldn't be personal, such as a surname.
- **Left out:** Funnel, which puts the server on the public internet. A
  family that wants a public address gets a domain and uses Caddy
  ([0010](0010-outside-access.md)).

## Reasons

- HTTPS and outside access with no domain, no open ports and no certificate
  steps.
- It keeps the app on loopback, as with Caddy.

## Alternatives rejected

- **Funnel, so phones need no Tailscale app:** opens a family's server to
  anyone on the internet, without the domain and proxy setup that 0010 asks
  for in that case.
