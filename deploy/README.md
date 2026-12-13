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

The last command prints the first admin's one-time set-up link. The service runs the release's own
Node, `/opt/nothomealone/current/node/bin/node`, never the system's.

## Resetting a locked-out admin

When an admin can't sign in and no other admin can help, run the same `systemd-run` command with
`dist/cli.js reset-admin <username>` in place of `dist/cli.js setup-link`. It clears the admin's
password, ends every session they have, and prints a one-time link, valid for
1 hour, to set a new password. It refuses an unknown username, a member who isn't an admin and a
disabled admin. Both commands write their own entry in the audit log, by "server command". In a
development checkout, `pnpm setup-link` and `pnpm reset-admin <username>` run them after
`pnpm build`.
