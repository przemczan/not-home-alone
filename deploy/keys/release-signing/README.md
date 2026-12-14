# Release signing keys

The ed25519 public keys a release trusts. Each release's `SHA256SUMS.sig` must
verify against at least one of them, and every tarball carries this folder as
`release-signing-keys/`, so an installed release checks the next one with the
keys it shipped with.

- `keys.json` lists each key: its `id` (the first 16 hex digits of the SHA-256
  of its raw 32 bytes), its `role` (`active`, `backup` or `previous`) and its
  `file`.
- `<id>.pem` is that key, as an SPKI PEM public key.

Only public keys belong here. A release is published only when exactly one
active key and at least one backup key are pinned. Make and rotate the keys as
[docs/installation/release-signing.md](../../../docs/installation/release-signing.md)
says.
