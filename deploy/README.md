# Installing a release by hand

Until the install script comes (part 12), a tarball from `pnpm release:build` is installed on
64-bit Raspberry Pi OS, or any systemd Linux of its architecture, with these commands, run as
root. Set `VERSION` and `ARCH` (`arm64` or `x64`) to the tarball's.

```sh
VERSION=0.0.0 ARCH=arm64
mkdir -p /opt/nothomealone/$VERSION
tar -xzf nothomealone-$VERSION-linux-$ARCH.tar.gz -C /opt/nothomealone/$VERSION --strip-components=1
ln -sfn $VERSION /opt/nothomealone/current
install -D -m 0644 /opt/nothomealone/current/deploy/sysusers/nothomealone.conf /etc/sysusers.d/nothomealone.conf
systemd-sysusers
install -d -m 0750 -g nothomealone /etc/nothomealone
printf 'PUBLIC_ORIGIN=%s\n' 'https://home.example.org' > /etc/nothomealone/config.env
chown root:nothomealone /etc/nothomealone/config.env && chmod 0640 /etc/nothomealone/config.env
install -m 0644 /opt/nothomealone/current/deploy/systemd/nothomealone.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now nothomealone
curl -fsS http://127.0.0.1:8470/api/v1/health
systemd-run --pipe --wait --quiet --uid=nothomealone --gid=nothomealone --property=UMask=0077 \
  --working-directory=/opt/nothomealone/current/server \
  --property=EnvironmentFile=/etc/nothomealone/config.env --setenv=DATA_DIR=/var/lib/nothomealone \
  /opt/nothomealone/current/node/bin/node dist/cli.js setup-link
```

The last command prints the first admin's one-time set-up link, which also enrols the admin's
authenticator app. The service runs the release's own Node, `/opt/nothomealone/current/node/bin/node`,
never the system's.

## The secret key

The server seals second factors' secrets and keys recovery codes with one secret,
`/var/lib/nothomealone/secret.key`: 32 random bytes the server makes on its first start, readable by
the service user alone. The server commands read the same file. When systemd hands the service a
credential named `secret.key` (`$CREDENTIALS_DIRECTORY/secret.key`), that one is read instead. A key
of any other length stops the server from starting. Without the key, every member's second factor
and recovery codes are lost: copy it along with the data folder, and keep the copy as private as
the data.

The unit doesn't give it with `LoadCredential=` yet. The install script (part 12) makes
`/etc/nothomealone/credentials/secret.key` and adds the line; until then the file the line names
doesn't exist, and systemd would refuse to start the service. The server commands, run with
`systemd-run` as above, get no credential either, so both read the key in the data folder.

## Sign-in providers

An admin adds Google, GitHub or a generic OpenID Connect provider in **Settings › Sign-in ›
Providers**. Register this redirect URI with the provider, which the add dialog shows before
saving:

```text
<PUBLIC_ORIGIN>/api/v1/sso/<provider id>/callback
```

such as `https://home.example.org/api/v1/sso/0b9c…/callback`. It is built on `PUBLIC_ORIGIN`, so
set that to the address members use before registering it. A generic provider's issuer must be
`https://` and its discovery document must name exactly that issuer. Only when `NODE_ENV` isn't
`production` is a loopback `http://` issuer (`http://127.0.0.1:<port>`, `http://localhost:<port>`
or `http://[::1]:<port>`) allowed too, for a local test provider; the installed service runs in
production and refuses one.

## Passkeys

A passkey belongs to the host name of `PUBLIC_ORIGIN`, which is its relying-party ID, and the
browser offers it only at that address over HTTPS. Members who open the instance at a LAN IP, or
any other address, can't add or use passkeys there and sign in with a password or a provider
instead. Changing `PUBLIC_ORIGIN` to another host name leaves every passkey added so far unusable.

## Resetting a locked-out admin

When an admin can't sign in and no other admin can help, run the same `systemd-run` command with
`dist/cli.js reset-admin <username>` in place of `dist/cli.js setup-link`. It clears the admin's
password, second factors and recovery codes, ends every session they have, and prints a one-time
link, valid for 1 hour, to set a new password and enrol a new authenticator app. It refuses an unknown username, a member who isn't an admin and a
disabled admin. Both commands write their own entry in the audit log, by "server command". In a
development checkout, `pnpm setup-link` and `pnpm reset-admin <username>` run them after
`pnpm build`.
