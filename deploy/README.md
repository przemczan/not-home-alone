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
