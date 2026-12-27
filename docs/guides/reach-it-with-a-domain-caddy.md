# Reach it with a domain (Caddy)

For a family with its own domain: Caddy serves NotHomeAlone at
`https://home.example.org` with a free certificate it gets and renews itself.
Anyone can open the address, like any website.

## Why HTTPS

Phones install NotHomeAlone as an app, and members sign in with passkeys,
only over HTTPS. The app itself listens on `127.0.0.1` only, so a proxy with a
real certificate always sits in front of it.

## Before you start

- **A domain or subdomain** for NotHomeAlone, such as `home.example.org`.
- **DNS records:** an `A` record (and `AAAA` for IPv6) pointing at your home's
  public IP address. If your provider changes that address now and then, use a
  dynamic DNS service, or your router's dynamic DNS setting, to keep the
  record up to date.
- **Ports 80 and 443** on the router forwarded to the server. Caddy needs both
  to get the certificate and to serve the site.
- **Nothing else on the server using ports 80 and 443,** or you add
  NotHomeAlone to the proxy that already does
  ([Your own proxy](#your-own-proxy-caddy-or-nginx)).

## Script install: `--with-caddy`

Install with your address and `--with-caddy`:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh \
  | sudo bash -s -- --with-caddy --public-origin https://home.example.org
```

The script:

1. adds Caddy's signed package repository and installs Caddy;
2. writes NotHomeAlone's site to `/etc/caddy/sites/nothomealone.caddyfile`;
3. adds one line to `/etc/caddy/Caddyfile`,
   `import /etc/caddy/sites/*.caddyfile`, and reloads Caddy.

Caddy then gets the certificate and renews it. Any other sites in your
Caddyfile are left as they are.

`--with-caddy` needs a domain on port 443: an IP address, `localhost` or
another port is refused. It works on an install you already have too: run the
one-liner again with `--with-caddy` (the address comes from your settings).
After that, every run of the one-liner rewrites the site for the address in
`/etc/nothomealone/config.env`. Uninstalling removes NotHomeAlone's site and
leaves Caddy installed.

## Your own proxy (Caddy or nginx)

Already run a proxy, or prefer to set it up yourself? Start from the examples
in [`deploy/proxy/`](../../deploy/proxy/), also on the server in
`/opt/nothomealone/current/deploy/proxy/`:

- [`Caddyfile.example`](../../deploy/proxy/Caddyfile.example) for Caddy 2.8 or
  later;
- [`nginx.conf.example`](../../deploy/proxy/nginx.conf.example) for nginx,
  with a certificate you get yourself, such as from Let's Encrypt.

Replace `home.example.org` with your host, and `8470` with `LISTEN_PORT` if
you changed it. Whatever proxy you use, keep three things from the examples:

- **WebSockets passed on.** Live updates, and Home Assistant's, are a WebSocket
  at `/api/v1/events`. Caddy passes it on by itself; nginx only with the
  `Upgrade` and `Connection` headers of the example. If you set nginx up from
  an example without them, add them, or screens change only when reopened.
- **No buffering of responses** (`flush_interval -1` in Caddy,
  `proxy_buffering off` in nginx), so answers arrive as they are sent.
- **No limit on the request body** (`client_max_body_size 0` and
  `proxy_request_buffering off` in nginx): uploads come in tus chunks that
  the server checks itself.

The proxy must run on the same server and connect to `127.0.0.1`: the app
trusts only a proxy on loopback to tell it the visitor's address.

## Compose install

The container listens on `127.0.0.1` on the host, so Caddy runs on the host,
not in Compose:

1. Install Caddy from its own package repository, following
   [Caddy's install guide](https://caddyserver.com/docs/install) for your
   system.
2. Put the contents of
   [`Caddyfile.example`](../../deploy/proxy/Caddyfile.example) in
   `/etc/caddy/Caddyfile`, with your host, and `127.0.0.1:` followed by your
   `LISTEN_PORT` (`8470` unless you set it in `.env`).
3. Run `sudo systemctl reload caddy`.

## What to set as `PUBLIC_ORIGIN`

Exactly `https://` and your host, with no path and no slash at the end:

```sh
PUBLIC_ORIGIN=https://home.example.org
```

Set it at install (`--public-origin`), in `/etc/nothomealone/config.env`, or in
`.env` for Compose.

- **Passkeys work only at this host.** A member who opens NotHomeAlone by the
  server's LAN IP, or any other address, can't add or use passkeys there and
  signs in with a password or a sign-in provider instead.
- **Changing the host name later makes every passkey unusable;** members add
  new ones. Pick a name you'll keep.
- **The Android app uses passkeys natively here.** The server answers
  `https://home.example.org/.well-known/assetlinks.json`, which tells Android
  the NotHomeAlone app may use its passkeys, so the app adds and uses them
  without opening the browser. The proxy must pass that path through to the
  server, as the installer's Caddy site and both examples in
  [`deploy/proxy/`](../../deploy/proxy/) do; there is nothing to set up.

## Check it works

1. Open `https://home.example.org` from a phone on mobile data, not your home
   Wi-Fi. The browser shows the padlock and the NotHomeAlone sign-in page (or
   set-up, before the first admin).
2. Install it as an app: **Add to Home Screen** in Safari, or **Install app**
   in Chrome.
3. Add a passkey to your account and sign in with it.

If the page doesn't load, check the DNS record (`dig home.example.org`), the
router's port forwarding, and Caddy's log: `journalctl -u caddy`.
