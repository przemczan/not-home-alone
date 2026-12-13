# Caddy's package signing keys

The installer installs Caddy with `--with-caddy` from Caddy's own signed package repository
([installation 0010](../../../docs/installation/decisions/0010-outside-access.md)). It trusts only
these keys, which ship in the signed release tarball, never a key fetched at install time.

| File                               | Repository                                                     | Installed as                                                                               | Fingerprint                                                                       |
| ---------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `caddy-stable-archive-keyring.gpg` | apt: `https://dl.cloudsmith.io/public/caddy/stable/deb/debian` | `/usr/share/keyrings/caddy-stable-archive-keyring.gpg`, named by the source's `Signed-By=` | `6576 0C51 EDEA 2017 CEA2 CA15 155B 6D79 CA56 EA34` (rsa4096, Caddy Web Server)   |
| `caddy-copr.asc`                   | dnf: COPR `@caddy/caddy`                                       | `/etc/pki/rpm-gpg/RPM-GPG-KEY-caddy-copr`, named by the repo's `gpgkey=file://`            | `4A76 F92F F6D4 0440 F8FC 4F36 C521 91B1 D605 147E` (rsa2048, expires 2028-10-07) |

The apt key is Cloudsmith's `gpg.key`, dearmored with `gpg --dearmor`; the COPR key is the
repository's `pubkey.gpg`, as published. Both were fetched on 2026-12-13.

To check a key before replacing it, compare its fingerprint with the one above and with Caddy's
install docs:

```sh
gpg --show-keys --with-fingerprint deploy/keys/caddy/caddy-stable-archive-keyring.gpg
gpg --show-keys --with-fingerprint deploy/keys/caddy/caddy-copr.asc
```

The COPR key expires on 2028-10-07: fetch the renewed one before then, check it is the same key
(the fingerprint stays), and replace the file.
