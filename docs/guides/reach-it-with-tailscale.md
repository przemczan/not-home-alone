# Reach it with Tailscale

For a family without a domain: Tailscale gives the server a real HTTPS
address, `https://<machine>.<tailnet>.ts.net`, that only your family's devices
can open. No open ports on the router, no certificate to look after.

## How it works

Tailscale links your devices into a private network, a *tailnet*.
`tailscale serve` publishes NotHomeAlone on the server's tailnet name with a
Let's Encrypt certificate that Tailscale gets and renews. The certificate is
real and every browser trusts it, so phones install the app and passkeys work.
Each member's phone runs the Tailscale app to reach the server.

## On the server

1. **Install Tailscale** with its
   [install guide for Linux](https://tailscale.com/download/linux), then sign
   the server in to your tailnet:

   ```sh
   sudo tailscale up
   ```

2. **Turn on MagicDNS and HTTPS certificates** in the Tailscale admin console,
   on the **DNS** page. The same page shows your tailnet's name, such as
   `tail1234.ts.net`.
3. **Give the server a name that isn't personal,** such as `home` or `hub`,
   not a surname, in the admin console's **Machines** page. The name appears
   in public certificate logs that anyone can search.
4. **Serve NotHomeAlone** on that name:

   ```sh
   sudo tailscale serve --bg 8470
   ```

   Use your `LISTEN_PORT` in place of `8470` if you changed it. `--bg` keeps
   serving after a reboot. This works for the script install and for Compose
   alike, as both listen on `127.0.0.1`. `sudo tailscale serve status` shows
   what is served.

The first visit to the address can take a few seconds while Tailscale gets
the certificate.

Don't add `--with-caddy` to the install: Tailscale already serves HTTPS, and
nothing needs ports 80 and 443 on the router.

## What to set as `PUBLIC_ORIGIN`

The server's full tailnet address, with `https://` and no path:

```sh
PUBLIC_ORIGIN=https://home.tail1234.ts.net
```

- **Script install:** give it at install, `--public-origin
  https://home.tail1234.ts.net` ([Install](install-with-the-script.md#install)),
  or change it later in `/etc/nothomealone/config.env` and restart
  ([Change the address](install-with-the-script.md#change-the-address)).
- **Compose:** in `.env`, then `docker compose up -d`.

Passkeys belong to this host name. **Renaming the machine, or the tailnet,
makes every passkey unusable:** members then sign in with their password or a
sign-in provider and add new passkeys. Opening the app at any other address,
such as the server's LAN or Tailscale IP, works without passkeys.

The Android app uses passkeys through the browser here: Android lets an app
use a server's passkeys natively only after Google checks the server's
`/.well-known/assetlinks.json`, and Google can't reach a tailnet. The app
notices and opens the browser for passkeys, as before. For native passkeys
in the app, give the server a public domain
([Reach it with a domain](reach-it-with-a-domain-caddy.md)).

## Members

Each member installs Tailscale on their phone (and computer) and signs in.
Then, one of two ways:

- **Share the server with them:** in the admin console's **Machines** page,
  share the server with the member's own Tailscale account. They see only that
  machine, and sharing is free.
- **Have them join the family's tailnet:** invite them from the admin console.
  The free Personal plan takes up to 6 users. They then reach the server and
  any other device you allow.

Either way, the member opens `https://home.tail1234.ts.net` with Tailscale
on, signs in to NotHomeAlone (or opens the invitation link an admin sent
them), and installs it as an app:
**Add to Home Screen** in Safari, or **Install app** in Chrome.

## Moving to a new server

The address belongs to the machine name. After
[moving the data](backups-and-restore.md#move-to-a-new-server):

1. Remove the old server from the tailnet, or rename it, in **Machines**.
2. Give the new server the old name, so the address, and with it every
   passkey, stays the same.
3. Run `sudo tailscale serve --bg 8470` on the new server.

## Left out: Funnel

Tailscale Funnel would put the server on the public internet, so phones
wouldn't need the Tailscale app. This guide leaves it out: a server open to
anyone needs the domain and proxy set-up of
[the Caddy guide](reach-it-with-a-domain-caddy.md).

For the same reason Claude on the web and on the phone can't connect to a server
only on your tailnet, while an app on a computer in it, such as Claude Code, can
([Connect Claude](connect-claude.md#what-address-it-needs)).

## Reference

- [Reaching it from outside the home](../installation/spec.md#reaching-it-from-outside-the-home)
  in the installation spec.
- Tailscale's own docs:
  [`tailscale serve`](https://tailscale.com/docs/features/tailscale-serve) and
  [HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates).
