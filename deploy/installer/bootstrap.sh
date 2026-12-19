#!/usr/bin/env bash
# NotHomeAlone's one-line installer, attached to each release as install.sh
# (docs/installation/install-script.md):
#
#   curl -fsSL https://github.com/<owner>/<name>/releases/latest/download/install.sh | sudo bash
#   curl -fsSL …/install.sh | sudo bash -s -- [--version X.Y.Z] [the installer's options]
#
# It first finds the release's tag: a release of both the server and the mobile app is tagged
# web-<server version>_mobile-<app version>, an older one v<version>. Every file then comes from
# that one tag. It downloads the release's SHA256SUMS and SHA256SUMS.sig and goes on only when the signature
# verifies with a release signing key pinned below (docs/installation/decisions/0013-release-signing.md).
# Then it downloads the tarball for this machine, checks it against SHA256SUMS, unpacks it into a
# temporary folder and runs the tarball's own installer with every option it doesn't take itself.
#
# The release build writes the repository and the pinned keys into this template
# (scripts/release/bootstrap.ts); unrendered, or rendered with no keys, it refuses to run.
set -euo pipefail

readonly REPOSITORY="@@REPOSITORY@@"
# Pairs of '<key id>' '<SPKI PEM>', one pair per pinned key.
readonly -a PINNED_KEYS=(@@PINNED_KEYS@@
)

readonly RELEASES_URL="https://github.com/$REPOSITORY/releases"
readonly MAX_SUMS_BYTES=16384
readonly MAX_SIGNATURES_BYTES=4096
readonly MAX_TARBALL_BYTES=268435456
readonly MAX_SIGNATURES=4
readonly VERSION_PATTERN='[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?'
readonly MOBILE_VERSION_PATTERN='[0-9]+\.[0-9]+\.[0-9]+'
# A release's tag: v<version> or <version>, or web-<version>_mobile-<app version>.
readonly TAG_PATTERN="^(v?$VERSION_PATTERN|web-${VERSION_PATTERN}_mobile-$MOBILE_VERSION_PATTERN)\$"
# GitHub's API lists releases newest first, at most 100 a page; each takes a few kilobytes.
readonly RELEASES_API_URL="https://api.github.com/repos/$REPOSITORY/releases?per_page=100"
readonly MAX_RELEASES_BYTES=16777216
readonly -a REQUIRED_TOOLS=(curl tar sha256sum mktemp uname openssl base64 id grep sed)

WORK_DIR=""

usage() {
  cat <<EOF
Usage: curl -fsSL $RELEASES_URL/latest/download/install.sh | sudo bash -s -- [options]

Downloads a NotHomeAlone release for this machine, checks the signature of its SHA256SUMS and
the tarball against it, then runs the release's installer, which installs NotHomeAlone or
upgrades it.

Options of this script:
  --version X.Y.Z       The release to install; the latest when left out.
  --tag TAG             The release to install by its tag, such as web-1.2.3_mobile-0.4.0, as
                        nothomealone update passes it; with --version, the tarball must be of it.
  -h, --help            Show this help.

Every other option goes to the release's installer unchanged:
  --public-origin URL   The address people open NotHomeAlone at.
  --language pl|en      The default language.
  --with-caddy          Also set up Caddy in front of NotHomeAlone.
  --yes                 Don't ask; take the given options and the defaults.
  --uninstall [--purge] Remove NotHomeAlone; --purge removes its data too.
EOF
}

# Prints why it stops to stderr and exits 1, nothing having been installed.
fail() {
  printf 'NotHomeAlone install: %s\nNothing was installed.\n' "$1" >&2
  exit 1
}

# Prints a mistake in this script's own options to stderr and exits 2.
usage_error() {
  printf 'NotHomeAlone install: %s\nRun it with --help for its options.\n' "$1" >&2
  exit 2
}

say() {
  printf '==> %s\n' "$1" >&2
}

# Fails unless the release build wrote the repository and at least one pinned key in.
check_rendered() {
  # The placeholders' marker, written so that the release build doesn't take it for one.
  local index id pem marker='@''@'
  [[ "$REPOSITORY" != *"$marker"* && "$REPOSITORY" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] ||
    fail "this script names no repository to download from: it is the template, not a release's install.sh."
  ((${#PINNED_KEYS[@]} > 0)) ||
    fail "this script pins no release signing key, so it can't check a release: use the install.sh attached to a release."
  ((${#PINNED_KEYS[@]} % 2 == 0)) ||
    fail "this script's pinned keys are broken: it is the template, not a release's install.sh."
  for ((index = 0; index < ${#PINNED_KEYS[@]}; index += 2)); do
    id="${PINNED_KEYS[index]}"
    pem="${PINNED_KEYS[index + 1]}"
    [[ "$id" =~ ^[0-9a-f]{16}$ && "$pem" == "-----BEGIN PUBLIC KEY-----"* && "$id$pem" != *"$marker"* ]] ||
      fail "this script's pinned keys are broken: it is the template, not a release's install.sh."
  done
}

check_root() {
  [[ "$(id -u)" == 0 ]] || fail "run it as root, such as with sudo."
}

check_tools() {
  local tool
  for tool in "${REQUIRED_TOOLS[@]}"; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is needed; install it and run this again."
  done
}

# openssl 3 or later verifies an ed25519 signature over a whole file (pkeyutl -rawin).
check_openssl() {
  local version
  version="$(openssl version 2>/dev/null || true)"
  [[ "$version" =~ ^OpenSSL\ ([0-9]+)\. ]] && ((10#${BASH_REMATCH[1]} >= 3)) ||
    fail "OpenSSL 3 or later is needed to check the release's signature; this system has \"${version:-none}\"."
}

# Prints the release architecture of this machine.
release_architecture() {
  local machine
  machine="$(uname -m)"
  case "$machine" in
    x86_64) printf 'x64\n' ;;
    aarch64) printf 'arm64\n' ;;
    *) fail "there is no NotHomeAlone release for a $machine machine, only for x86_64 and aarch64." ;;
  esac
}

# Downloads the URL into the file over HTTPS only, refusing more than the cap in bytes.
download() {
  local url="$1" file="$2" cap="$3" status=0
  curl --proto '=https' --tlsv1.2 -fsSL --max-filesize "$cap" -o "$file" "$url" || status=$?
  ((status != 63)) || fail "${url##*/} is larger than $cap bytes."
  ((status == 0)) || return "$status"
  (($(wc -c <"$file") <= cap)) || fail "${url##*/} is larger than $cap bytes."
}

# Prints the latest release's tag, read from where releases/latest redirects to
# (…/releases/tag/<tag>). Every file is then downloaded from that tag, not from latest/download/,
# so a release published meanwhile can't swap the tarball for another than SHA256SUMS lists.
latest_tag() {
  local location tag=""
  location="$(curl --proto '=https' --tlsv1.2 -fsS -o /dev/null -w '%{redirect_url}' "$RELEASES_URL/latest")" ||
    fail "could not ask $RELEASES_URL/latest which release is the latest."
  [[ "$location" =~ ^https://github\.com/[^/]+/[^/]+/releases/tag/([^/?#]+)$ ]] && tag="${BASH_REMATCH[1]}"
  [[ "$tag" =~ $TAG_PATTERN ]] ||
    fail "$RELEASES_URL/latest leads to no release's tag (\"${location:-nowhere}\"); is there a release yet?"
  printf '%s\n' "$tag"
}

# Prints `<tag> <draft>` for each release in GitHub's JSON list of releases, in its order. It reads
# only the releases' own "tag_name" and "draft" keys: a quote inside a string, such as in release
# notes, is escaped, so no text there matches, and the assets have neither key. Each release holds
# both once, always in the same order, so a pair is printed once both are read. grep and sed read
# it, as the systems this runs on needn't have jq.
release_tags() {
  local token tag="" draft=""
  while IFS= read -r token; do
    case "$token" in
      tag_name:*) tag="${token#tag_name:}" ;;
      draft:*) draft="${token#draft:}" ;;
    esac
    if [[ -n "$tag" && -n "$draft" ]]; then
      printf '%s %s\n' "$tag" "$draft"
      tag=""
      draft=""
    fi
  done < <(grep -oE '"(tag_name|draft)"[[:space:]]*:[[:space:]]*("([^"\\]|\\.)*"|true|false)' -- "$1" |
    sed -E 's/^"([a-z_]+)"[[:space:]]*:[[:space:]]*"?/\1:/; s/"$//')
}

# Prints the tag of the newest release of the version, drafts left out: v<version> as releases
# were tagged before the mobile app, <version>, or web-<version>_mobile-<app version>. Several
# releases may carry one server version, one per app version; the newest has the newest app.
version_tag() {
  local version="$1" list="$2" tag draft
  download "$RELEASES_API_URL" "$list" "$MAX_RELEASES_BYTES" ||
    fail "could not list the releases at $RELEASES_API_URL."
  while read -r tag draft; do
    [[ "$draft" == false && "$tag" =~ $TAG_PATTERN ]] || continue
    if [[ "$tag" == "v$version" || "$tag" == "$version" ||
      ("$tag" == "web-${version}_mobile-"* && "${tag#"web-${version}_mobile-"}" =~ ^$MOBILE_VERSION_PATTERN$) ]]; then
      printf '%s\n' "$tag"
      return 0
    fi
  done < <(release_tags "$list")
  fail "there is no release of version $version among the 100 newest at $RELEASES_URL."
}

# Fails unless the file is non-empty and each of its lines, the last included, ends in a newline and
# holds printable ASCII only.
check_text_lines() {
  local file="$1" what="$2"
  [[ -s "$file" && -z "$(tail -c 1 -- "$file")" ]] ||
    fail "$what is malformed: it must hold lines, each ending in a newline."
  [[ "$(LC_ALL=C tr -d '[:print:]\n' <"$file" | wc -c)" == 0 ]] ||
    fail "$what is malformed: it holds bytes that aren't printable text."
}

# Prints the PEM of the pinned key with the id, or returns 1 for a key that isn't pinned.
pinned_key() {
  local index
  for ((index = 0; index < ${#PINNED_KEYS[@]}; index += 2)); do
    if [[ "${PINNED_KEYS[index]}" == "$1" ]]; then
      printf '%s\n' "${PINNED_KEYS[index + 1]}"
      return 0
    fi
  done
  return 1
}

# Verifies one signature line's base64 signature over SHA256SUMS with the pinned key's PEM.
verify_one() {
  local sums="$1" key_id="$2" encoded="$3" folder="$4"
  pinned_key "$key_id" >"$folder/$key_id.pem"
  printf '%s' "$encoded" | base64 -d >"$folder/$key_id.sig" 2>/dev/null ||
    fail "SHA256SUMS.sig is malformed: the signature by key $key_id isn't base64."
  [[ "$(wc -c <"$folder/$key_id.sig")" == 64 ]] ||
    fail "SHA256SUMS.sig is malformed: the signature by key $key_id isn't 64 bytes."
  openssl pkeyutl -verify -pubin -inkey "$folder/$key_id.pem" -rawin -in "$sums" \
    -sigfile "$folder/$key_id.sig" >/dev/null 2>&1 ||
    fail "the signature of SHA256SUMS by key $key_id doesn't verify: the release's files were changed."
}

# Verifies SHA256SUMS with SHA256SUMS.sig, as scripts/release/signing.ts does: 1 to 4 lines of
# `ed25519 <key id> <base64 of 64 bytes>`, each key once; lines of keys that aren't pinned are
# skipped; at least one pinned key must verify and none may fail.
verify_signatures() {
  local sums="$1" signatures="$2" folder="$3" line key_id encoded count=0 verified=0
  local -A seen=()
  check_text_lines "$signatures" SHA256SUMS.sig
  mkdir -- "$folder"
  while IFS= read -r line; do
    count=$((count + 1))
    ((count <= MAX_SIGNATURES)) ||
      fail "SHA256SUMS.sig is malformed: it holds more than $MAX_SIGNATURES lines."
    [[ "$line" =~ ^ed25519\ ([0-9a-f]{16})\ ([A-Za-z0-9+/]{85}[AQgw]==)$ ]] ||
      fail "SHA256SUMS.sig is malformed: line $count isn't \"ed25519 <key id> <signature>\"."
    key_id="${BASH_REMATCH[1]}"
    encoded="${BASH_REMATCH[2]}"
    [[ -z "${seen[$key_id]:-}" ]] || fail "SHA256SUMS.sig is malformed: key $key_id signs twice."
    seen[$key_id]=1
    pinned_key "$key_id" >/dev/null || continue
    verify_one "$sums" "$key_id" "$encoded" "$folder"
    verified=$((verified + 1))
  done <"$signatures"
  ((verified > 0)) ||
    fail "SHA256SUMS.sig holds no signature by a key this script pins. If the release is genuine, this script is too old: download the latest install.sh."
  say "SHA256SUMS is signed by a pinned key"
}

# Fails unless every line of SHA256SUMS is `<sha256>  <file name>`, each name once, as
# scripts/release/checksums.ts reads it.
check_sums() {
  local sums="$1" line name
  local -A seen=()
  check_text_lines "$sums" SHA256SUMS
  while IFS= read -r line; do
    [[ "$line" =~ ^([0-9a-f]{64})\ \ ([^/]+)$ ]] || fail "SHA256SUMS is malformed: \"$line\"."
    name="${BASH_REMATCH[2]}"
    [[ "$name" != . && "$name" != .. ]] || fail "SHA256SUMS is malformed: \"$line\"."
    [[ -z "${seen[$name]:-}" ]] || fail "SHA256SUMS lists $name twice."
    seen[$name]=1
  done <"$sums"
}

# Prints `<version> <sha256>` of the one tarball SHA256SUMS lists for the architecture.
tarball_in_sums() {
  local sums="$1" architecture="$2" line found="" count=0
  local pattern="^([0-9a-f]{64})  nothomealone-($VERSION_PATTERN)-linux-$architecture\.tar\.gz$"
  while IFS= read -r line; do
    if [[ "$line" =~ $pattern ]]; then
      found="${BASH_REMATCH[2]} ${BASH_REMATCH[1]}"
      count=$((count + 1))
    fi
  done <"$sums"
  ((count > 0)) || fail "the release has no tarball for linux-$architecture."
  ((count == 1)) || fail "SHA256SUMS lists $count tarballs for linux-$architecture, not one."
  printf '%s\n' "$found"
}

check_tarball_sum() {
  local tarball="$1" expected="$2" actual
  read -r actual _ < <(sha256sum -- "$tarball")
  [[ "$actual" == "$expected" ]] ||
    fail "${tarball##*/} doesn't match SHA256SUMS (expected $expected, got $actual)."
}

# Fails unless every entry of the tarball, listed into the file, is its top folder or inside it,
# with no `..` and no absolute path.
check_tarball_entries() {
  local tarball="$1" top="$2" list="$3" entry count=0
  tar -tzf "$tarball" >"$list" || fail "${tarball##*/} can't be read."
  while IFS= read -r entry; do
    count=$((count + 1))
    [[ "$entry" != /* && "/$entry/" != */../* ]] ||
      fail "${tarball##*/} holds an unsafe path: \"$entry\"."
    [[ "$entry" == "$top" || "$entry" == "$top/" || "$entry" == "$top/"* ]] ||
      fail "${tarball##*/} holds \"$entry\", outside its folder $top/."
  done <"$list"
  ((count > 0)) || fail "${tarball##*/} is empty."
}

# Runs the installer with bash, as the temporary folder may be on a noexec /tmp. Run as
# `curl … | sudo bash`, this script's stdin is the pipe it was read from, so the installer gets the
# terminal instead when there is one, and otherwise nothing.
run_installer() {
  local installer="$1"
  shift
  if [[ -t 0 ]]; then
    bash "$installer" "$@"
  elif { true </dev/tty; } 2>/dev/null; then
    bash "$installer" "$@" </dev/tty
  else
    bash "$installer" "$@" </dev/null
  fi
}

remove_work_dir() {
  [[ -z "$WORK_DIR" ]] || rm -rf -- "$WORK_DIR"
}

main() {
  local version="" tag="" architecture release_url listed tarball_version expected name status=0
  local -a installer_options=()
  while (($# > 0)); do
    case "$1" in
      --version)
        (($# >= 2)) || usage_error "--version needs a version such as 1.2.3."
        version="$2"
        shift
        ;;
      --version=*) version="${1#*=}" ;;
      --tag)
        (($# >= 2)) || usage_error "--tag needs a release's tag such as web-1.2.3_mobile-0.4.0."
        tag="$2"
        shift
        ;;
      --tag=*) tag="${1#*=}" ;;
      -h | --help)
        usage
        return 0
        ;;
      *) installer_options+=("$1") ;;
    esac
    shift
  done
  [[ -z "$version" || "$version" =~ ^$VERSION_PATTERN$ ]] ||
    usage_error "\"$version\" is not a version such as 1.2.3."
  [[ -z "$tag" || "$tag" =~ $TAG_PATTERN ]] ||
    usage_error "\"$tag\" is not a release's tag such as v1.2.3 or web-1.2.3_mobile-0.4.0."

  check_rendered
  check_root
  check_tools
  check_openssl
  architecture="$(release_architecture)"

  WORK_DIR="$(mktemp -d)"
  trap remove_work_dir EXIT
  mkdir -- "$WORK_DIR/download" "$WORK_DIR/release"

  if [[ -z "$tag" && -n "$version" ]]; then
    tag="$(version_tag "$version" "$WORK_DIR/download/releases.json")"
  elif [[ -z "$tag" ]]; then
    tag="$(latest_tag)"
  fi
  release_url="$RELEASES_URL/download/$tag"
  say "Release $tag"
  download "$release_url/SHA256SUMS" "$WORK_DIR/download/SHA256SUMS" "$MAX_SUMS_BYTES" ||
    fail "could not download $release_url/SHA256SUMS."
  download "$release_url/SHA256SUMS.sig" "$WORK_DIR/download/SHA256SUMS.sig" "$MAX_SIGNATURES_BYTES" ||
    fail "could not download $release_url/SHA256SUMS.sig; a release without a signature can't be installed."
  verify_signatures "$WORK_DIR/download/SHA256SUMS" "$WORK_DIR/download/SHA256SUMS.sig" \
    "$WORK_DIR/signatures"
  check_sums "$WORK_DIR/download/SHA256SUMS"

  listed="$(tarball_in_sums "$WORK_DIR/download/SHA256SUMS" "$architecture")"
  tarball_version="${listed%% *}"
  expected="${listed#* }"
  [[ -z "$version" || "$tarball_version" == "$version" ]] ||
    fail "release $version's SHA256SUMS lists version $tarball_version."
  name="nothomealone-$tarball_version-linux-$architecture"

  say "Downloading NotHomeAlone $tarball_version for linux-$architecture"
  download "$release_url/$name.tar.gz" \
    "$WORK_DIR/download/$name.tar.gz" "$MAX_TARBALL_BYTES" ||
    fail "could not download $name.tar.gz."
  check_tarball_sum "$WORK_DIR/download/$name.tar.gz" "$expected"
  say "$name.tar.gz matches SHA256SUMS"
  check_tarball_entries "$WORK_DIR/download/$name.tar.gz" "$name" "$WORK_DIR/entries"
  tar --no-same-owner -xzf "$WORK_DIR/download/$name.tar.gz" -C "$WORK_DIR/release" ||
    fail "could not unpack $name.tar.gz."
  [[ -f "$WORK_DIR/release/$name/installer/install.sh" ]] ||
    fail "$name.tar.gz holds no installer/install.sh."

  run_installer "$WORK_DIR/release/$name/installer/install.sh" "${installer_options[@]}" ||
    status=$?
  exit "$status"
}

main "$@"
