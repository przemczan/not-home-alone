# Release signing: the maintainer's guide

How the maintainer makes the release signing keys, sets up GitHub, cuts a
release and handles a lost or rotated key. The scheme is
[0013](decisions/0013-release-signing.md); this page is the set-up only the
maintainer can do.

## What a release holds

Each GitHub Release `v<X.Y.Z>` carries:

- `nothomealone-<X.Y.Z>-linux-x64.tar.gz` and `nothomealone-<X.Y.Z>-linux-arm64.tar.gz`
- `openapi-v<n>.json`, the committed OpenAPI file of each API version that
  isn't retired ([architecture 0015](../architecture/decisions/0015-openapi-file-published.md))
- `install.sh`, the one-line installer, with the repository and the pinned keys
  written into it ([install script](install-script.md))
- `compose.yaml`, the Compose file for the container install, with
  `image: ghcr.io/<owner>/nothomealone:<tag>`. The tag is the major, `X`, or
  `0.Y` while the major is 0; a prerelease names its own exact tag
- `image-digest.txt`, one line: `ghcr.io/<owner>/nothomealone@sha256:<index digest>`
- `SHA256SUMS`, in `sha256sum`'s format, listing every other file
- `SHA256SUMS.sig`, 1 to 4 lines of `ed25519 <key id> <base64 signature>`,
  each a signature over the exact bytes of `SHA256SUMS`

The image has the tags `X.Y.Z`, `X.Y`, `X` and `latest`; a prerelease gets
only its own tag. The `publish` job makes them from the signed digest alone,
and the Release stays a draft unless every tag resolves to that digest.

A server trusts the public keys in `deploy/keys/release-signing/`, which every
tarball carries as `release-signing-keys/`. A release passes only when at least
one pinned key's signature verifies and none fails; lines by keys it doesn't
pin are skipped.

## The two keys

- **Active key:** signs every release. Its private key lives only in the
  `release-signing` GitHub environment.
- **Backup key:** signs nothing in normal times. Its private key never goes
  on GitHub. Keep it offline: one copy in a password manager and one on
  removable media kept somewhere safe.

The release workflow refuses to publish unless exactly one active key and at
least one backup key are pinned.

## One-time set-up

### 1. Make both keys

On a machine you trust, in a checkout of the repository, run:

```sh
umask 077
mkdir -p ~/nothomealone-keys
pnpm release:keygen --role active --private-out ~/nothomealone-keys/active.pem
pnpm release:keygen --role backup --private-out ~/nothomealone-keys/backup.pem
```

Each command prints the key's id. The private key goes to the file you name,
readable by you alone; the command refuses a path inside the repository or a
file that already exists. The public key and its entry in `keys.json` go to
`deploy/keys/release-signing/`.

Open a pull request with the changed `deploy/keys/release-signing/` folder
(the two `.pem` files and `keys.json`) and merge it. It holds public keys
only.

Store `backup.pem` in your password manager and on removable media, then
delete it from the machine.

### 2. Make the `release-signing` environment

In the repository on GitHub, open **Settings › Environments › New
environment** and name it `release-signing`. Then:

1. **Required reviewers:** add yourself, so every signing run waits for your
   approval. Leave "Prevent self-review" off if you are the only maintainer.
2. **Deployment branches and tags:** choose "Selected branches and tags" and
   add the branch `main` only.
3. **Environment secrets:** add `RELEASE_SIGNING_KEY` and paste the whole of
   `active.pem`, from `-----BEGIN PRIVATE KEY-----` to
   `-----END PRIVATE KEY-----`.

Then delete `active.pem` from your machine. GitHub keeps the only copy; if it
is ever lost, the backup key takes over (see below).

### 3. Set the repository's permissions

- **Settings › Actions › General › Workflow permissions:** choose "Read
  repository contents and packages permissions". The release workflow asks for
  `contents: write` in its publishing job alone.
- **Settings › Branches** (or **Rules › Rulesets**): protect `main`. Require a
  pull request before merging and block force pushes and deletion, so nobody
  can run the signing job on code that skipped review.

### 4. Set up the image's package

After the first release has pushed the image, open the package `nothomealone`
on GitHub (your profile or organisation, **Packages**):

1. **Package settings › Change visibility:** make it public, so admins can
   pull without signing in.
2. Check it is linked to the repository. The image's
   `org.opencontainers.image.source` label does this; if the package shows no
   repository, use **Connect repository**.
3. **Package settings › Manage Actions access:** if the package was created
   some other way, give this repository's Actions write access.

## Cutting a release

1. Set `version` in the root `package.json` to the new version, such as
   `1.2.3`, in a pull request, and merge it to `main`.
2. Open **Actions › Release › Run workflow**, pick the branch `main`, enter the
   same version and run it.
3. The `build` job checks that it runs on `main`, that the version is the one
   in `package.json` and that tag `v<version>` doesn't exist yet. It then
   lints, type checks, tests, builds both tarballs, adds the OpenAPI files and
   `install.sh`, and writes `SHA256SUMS`. It holds no secret.
4. The `image` job builds the image from those tarballs, runs the Compose smoke
   test, pushes it by digest alone (no tags), writes `image-digest.txt` and
   `compose.yaml`, and writes `SHA256SUMS` again to list them.
5. The `sign` job waits for you. Open the run, check the `build` job passed
   and its version is right, then **Review deployments › release-signing ›
   Approve**. The job signs `SHA256SUMS` and verifies the signature.
6. The `publish` job verifies again, makes tag `v<version>` on the commit that
   was built, uploads every file to a draft release, makes the image tags
   from the signed digest and then makes the release public.

The jobs run in the order build, image, sign, publish.

### When a job fails

- **`image` fails** (the smoke test or the push): nothing was signed or
  published. Fix the cause and run the workflow again. A digest that was
  already pushed stays untagged and harmless.
- **You reject the signing:** the digest the `image` job pushed stays in the
  package, untagged. Delete it from the package's page, under its versions
  (**Package settings**, or the package's version list).
- **`publish` fails before the release is public,** such as when a tag doesn't
  resolve to the signed digest: the release stays a draft, which only
  maintainers see. Read the job's log, delete the draft on the Releases page,
  then run the workflow again. Tags it already moved point at the signed
  digest only, and the next run moves them again.

## Checking a release by hand

Download every file of the release into an empty folder, with `openssl` 3
installed, and run:

```sh
sha256sum -c --strict SHA256SUMS
line=$(grep "^ed25519 <active key id> " SHA256SUMS.sig)
echo "$line" | cut -d' ' -f3 | base64 -d > signature.bin
openssl pkeyutl -verify -pubin -rawin \
  -inkey <checkout>/deploy/keys/release-signing/<active key id>.pem \
  -in SHA256SUMS -sigfile signature.bin
```

`sha256sum` must print `OK` for every file, and `openssl` must print
`Signature Verified Successfully`. From a checkout,
`pnpm release:verify <folder>` does both checks against the pinned keys.

## Rotating the active key

Rotate when you want a fresh key, with the old one safe:

1. In `deploy/keys/release-signing/keys.json`, change the active key's `role`
   to `previous`.
2. Make a new active key with `pnpm release:keygen --role active --private-out
   <path outside the repository>`, and merge the change.
3. In the `release-signing` environment, add the old private key as
   `RELEASE_SIGNING_KEY_PREVIOUS` and put the new one in
   `RELEASE_SIGNING_KEY`. You need the old key's PEM for this; if you no
   longer have it, follow "Losing the active key" instead.
4. For 12 months, each release is signed by both keys (the workflow adds the
   previous key's line whenever that secret is set), so a server still on a
   release from before the rotation, which trusts only the old key, still
   updates.
5. After 12 months, delete `RELEASE_SIGNING_KEY_PREVIOUS` and remove the
   `previous` entry and its `.pem` from `deploy/keys/release-signing/`. A
   server still older than the rotation then updates once by hand.

To add a line by a key that isn't on GitHub, such as the offline backup key,
to a release folder you hold locally, sign it again with
`pnpm release:sign --folder <folder> --key-file <private key> --append`. A
file holds at most 4 lines.

## Losing the active key

If the active key is lost or leaked, the backup key takes over at once. Every
installed release already trusts it, so no server is stranded.

1. In `keys.json`, make the backup key `active`, and remove the old active
   key's entry and its `.pem`: a release pins exactly one active key, and a
   key nobody holds any more shouldn't stay trusted.
2. Make a new backup key with `pnpm release:keygen --role backup
   --private-out <path outside the repository>`, and store it offline as in
   the set-up.
3. Put the old backup's private key in `RELEASE_SIGNING_KEY`, merge the key
   change and cut a release.
4. If the old key leaked, publish a GitHub security advisory telling admins to
   update. Until a server installs the new release, it still trusts the
   leaked key, but the key alone isn't enough: a release must also come from
   this repository's GitHub Releases.

If only the backup key is lost or leaked, make a new backup key, remove the
old entry, and cut a normal release signed by the active key.

## Losing both keys

No new release can then reach a server by itself: every installed release
trusts only the lost keys, so updates from Settings and the install script's
check refuse everything new. Make a new pair of keys, publish a release that
pins them, and tell admins to install it once by hand, checking its key ids
against `deploy/keys/release-signing/` in the repository. After that, updates
work again. There is no shortcut, so keep the backup key safe.

## Trying it locally

A dry run with throwaway keys, from a checkout after `pnpm install`. It
touches neither the pinned keys nor GitHub:

```sh
scratch=$(mktemp -d)
pnpm release:build
pnpm release:assemble --repository owner/nothomealone
pnpm release:keygen --role active --private-out "$scratch/active.pem" --keys-dir "$scratch/keys"
pnpm release:keygen --role backup --private-out "$scratch/backup.pem" --keys-dir "$scratch/keys"
pnpm release:sign --folder dist/release --keys "$scratch/keys" --key-file "$scratch/active.pem"
pnpm release:verify dist/release --keys "$scratch/keys"
rm -rf "$scratch"
```

`release:build` builds both tarballs for the version in `package.json` into
`dist/release`; `release:assemble` adds the OpenAPI files and `install.sh`
(rendered with the keys pinned in `deploy/keys/release-signing/`, none in a
checkout, so it refuses to run) and writes `SHA256SUMS`; `release:verify` exits non-zero on any failure.
