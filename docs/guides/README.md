# Guides

Step-by-step guides for a family that runs NotHomeAlone on its own server:
installing it, keeping it up to date and backed up, reaching it from outside
the home, letting a locked-out admin back in, and connecting it to Claude, Home
Assistant and other services.

## Which install to choose

- **The install script** is the main way. It runs NotHomeAlone as a system
  service on 64-bit Raspberry Pi OS, Debian, Ubuntu, Fedora, RHEL, AlmaLinux or
  Rocky, and an admin can install updates from **Settings › Updates**.
- **Docker Compose** suits a server that already runs its services in
  containers. You update it by pulling the image; Settings shows the commands
  but doesn't update it itself.

Both keep the same data, take the same backups and have the same commands.

## Which way in from outside the home

Phones and browsers need HTTPS to install the app and to use passkeys, so
NotHomeAlone is always reached through a proxy with a real certificate.

- **You have a domain** (or will buy one): use Caddy. Anyone can open the
  address, like any website.
- **You have no domain:** use Tailscale. Only devices on your tailnet can open
  it, with no open ports on the router.

If a member wants to use Claude on the web or the phone with it, choose the
domain: Claude reaches only a server that is open to the internet
([Connect Claude](connect-claude.md#what-address-it-needs)).

Choose before you install: the address you pick becomes `PUBLIC_ORIGIN`, and
passkeys work only at that address.

## The guides

- [install-with-the-script.md](install-with-the-script.md): install, the first admin, updates, a new address and uninstalling, with the install script.
- [install-with-compose.md](install-with-compose.md): the same with Docker Compose.
- [backups-and-restore.md](backups-and-restore.md): the daily snapshots, a copy off the server, restoring, and moving to a new server.
- [reach-it-with-a-domain-caddy.md](reach-it-with-a-domain-caddy.md): HTTPS at your own domain with Caddy, or with your own proxy.
- [reach-it-with-tailscale.md](reach-it-with-tailscale.md): HTTPS without a domain, with `tailscale serve`.
- [regain-access.md](regain-access.md): let a locked-out admin back in from the server's shell, with `reset-admin`.
- [connect-claude.md](connect-claude.md): let Claude on the web, on the phone or on a computer read and add things as you.
- [connect-home-assistant-or-a-script.md](connect-home-assistant-or-a-script.md): make a connection with a token, read and send with it, hear live events, and which places members are at.
- [receive-a-webhook.md](receive-a-webhook.md): have the server call an address of yours, and check the signature.
- [connect-an-ai-provider.md](connect-an-ai-provider.md): Claude, OpenAI or a model at home, for "Just say it".
- [demo-mode.md](demo-mode.md): a separate demo server with `DEMO_MODE`, where an app store's reviewers sign in without a second factor.

## Reference

- [deploy/README.md](../../deploy/README.md): the install script, the `nothomealone` command, backups and restore in full.
- [deploy/container/README.md](../../deploy/container/README.md): the Compose file, its settings and commands in full.
- [installation](../installation/README.md): the installation spec and its decisions.
