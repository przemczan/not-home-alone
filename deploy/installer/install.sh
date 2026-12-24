#!/usr/bin/env bash
# NotHomeAlone's tarball installer (docs/installation/install-script.md). Each release ships it as
# installer/install.sh, next to VERSION, ARCH, server/, node/ and deploy/; it installs, upgrades and
# uninstalls, and downloads nothing:
#
#   sudo bash installer/install.sh [--public-origin URL] [--language pl|en] [--with-caddy] [--yes]
#                                  [--update-from-git URL --branch NAME [--branches GLOB]]
#                                                                         (git mode, a test instance)
#   sudo bash installer/install.sh --uninstall [--purge]
#   bash installer/install.sh --apply-update      (the update helper's, as root)
#
# Exits 0 when done, 1 when it failed or refused, 2 on bad usage.
# Test hooks: NOTHOMEALONE_ROOT prefixes every path it touches on disk, /proc/meminfo too;
# NOTHOMEALONE_TTY replaces /dev/tty, where every question is asked (stdin is this script itself
# under curl | bash).
set -euo pipefail
shopt -s inherit_errexit nullglob
umask 022

readonly ROOT="${NOTHOMEALONE_ROOT:-}"
readonly TTY_PATH="${NOTHOMEALONE_TTY:-/dev/tty}"

readonly SERVICE_USER=nothomealone
readonly SERVICE_UNIT=nothomealone.service
readonly OPT_DIR=/opt/nothomealone
readonly CLI_PATH=/usr/local/bin/nothomealone
readonly HELPER_DIR=/usr/lib/nothomealone
# The update helper's code, run by root (docs/installation/updates-and-backups.md#the-helper-service).
readonly HELPER_CODE_DIR=$HELPER_DIR/helper
readonly POLKIT_RULE_NAME=50-nothomealone-update.rules
# The rule as the installer keeps it, for `nothomealone update-from-ui on` to put back.
readonly POLKIT_RULE_SOURCE=$HELPER_DIR/$POLKIT_RULE_NAME
readonly POLKIT_RULE=/etc/polkit-1/rules.d/$POLKIT_RULE_NAME
readonly SYSUSERS_FILE=/usr/lib/sysusers.d/nothomealone.conf
# Where deploy/README.md's install by hand put the sysusers file.
readonly MANUAL_SYSUSERS_FILE=/etc/sysusers.d/nothomealone.conf
readonly CONFIG_DIR=/etc/nothomealone
readonly CONFIG_FILE=$CONFIG_DIR/config.env
readonly CREDENTIALS_DIR=$CONFIG_DIR/credentials
# Updates from Settings are off while it exists (`nothomealone update-from-ui off`).
readonly UPDATE_SWITCH_MARKER=$CONFIG_DIR/update-from-ui-off
readonly SECRET_KEY_FILE=$CREDENTIALS_DIR/secret.key
readonly SECRET_KEY_BYTES=32
readonly DATA_DIR=/var/lib/nothomealone
# The key the server made itself in an install by hand, before LoadCredential=.
readonly MANUAL_SECRET_KEY_FILE=$DATA_DIR/secret.key
readonly UPDATES_DIR=$DATA_DIR/updates
readonly UPDATE_STATE_DIR=/var/lib/nothomealone-update
readonly RUN_DIR=/run/nothomealone
readonly UNIT_DIR=/etc/systemd/system
# Git mode's (docs/installation/git-mode.md): the build user, its state folder and the units that
# run as it, as packages/update-helper/src/paths.ts names them.
readonly BUILD_USER=nothomealone-build
readonly BUILD_DIR=/var/lib/nothomealone-build
readonly GIT_CHECK_UNIT=nothomealone-update-git-check.service
readonly BUILD_UNIT=nothomealone-update-build.service
readonly SWITCH_UNIT=nothomealone-update-switch.service
# The branch the instance is on, which after this installer's first copy only the build user's
# units write (git-mode.md, Switching branches).
readonly SELECTED_BRANCH_FILE=$BUILD_DIR/selected-branch
readonly MAIN_BRANCH=main
readonly CADDY_FILE=/etc/caddy/Caddyfile
readonly CADDY_SITE=/etc/caddy/sites/nothomealone.caddyfile
readonly CADDY_IMPORT='import /etc/caddy/sites/*.caddyfile'
readonly CADDY_IMPORT_LINE="$CADDY_IMPORT # added by the NotHomeAlone installer"
readonly CADDY_APT_KEYRING=/usr/share/keyrings/caddy-stable-archive-keyring.gpg
readonly CADDY_APT_SOURCES=/etc/apt/sources.list.d/caddy-stable.sources
readonly CADDY_DNF_KEY=/etc/pki/rpm-gpg/RPM-GPG-KEY-caddy-copr
readonly CADDY_DNF_REPO=/etc/yum.repos.d/caddy.repo

readonly DEFAULT_PORT=8470
readonly DEFAULT_LANGUAGE=pl
readonly MIN_SYSTEMD=252
readonly MIN_OPT_KB=$((500 * 1024))
readonly MIN_VAR_LIB_KB=$((2 * 1024 * 1024))
# Git mode builds on the server: the clone, pnpm's store and the build in /var/lib, and a build's
# memory beside the app's (git-mode.md, Memory and disk).
readonly MIN_BUILD_VAR_LIB_KB=$((4 * 1024 * 1024))
readonly MIN_BUILD_MEMORY_KB=$((2 * 1024 * 1024))
readonly LOW_BUILD_MEMORY_KB=$((4 * 1024 * 1024))
readonly HEALTH_SECONDS=30
readonly SEMVER_PATTERN='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$'
# A repository and a branch git mode takes, the same rules as packages/update-helper/src/
# update-source.ts: https://…, ssh://… or git@host:owner/repo(.git); a branch of git's safe
# characters, not starting with - or /, which valid_branch checks further.
readonly GIT_REPOSITORY_PATTERN='^((https|ssh)://[A-Za-z0-9._~%@:-]+(/[A-Za-z0-9._~%+-]+)+|git@[A-Za-z0-9.-]+:[A-Za-z0-9._~-]+(/[A-Za-z0-9._~-]+)*)/?$'
readonly GIT_BRANCH_PATTERN='^[A-Za-z0-9._][A-Za-z0-9._/-]{0,254}$'
# The branches git mode may switch to, as update-source.ts's BRANCH_GLOB: a branch name's characters,
# * for any run of them (/ too) and ? for one.
readonly GIT_BRANCHES_PATTERN='^[A-Za-z0-9._/*?-]{1,255}$'
# What git mode means for who can run code as root here, said before and after a git-mode install
# (docs/installation/decisions/0027-git-mode-test-instances.md).
readonly GIT_GUARANTEE='Anyone who can push a branch to this repository can run code as root on this instance.'
readonly ORIGIN_PATTERN='^https://([A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:.]+\])(:[0-9]{1,5})?$'
readonly SUPPORTED_SYSTEMS='Debian 12+, Ubuntu 24.04+, Fedora 40+, RHEL, AlmaLinux or Rocky Linux 9+, or 64-bit Raspberry Pi OS'
readonly RASPBIAN_REFUSAL='Raspberry Pi OS (32-bit) is not supported: install 64-bit Raspberry Pi OS (Lite or Desktop) on a Raspberry Pi 4 or 5.'

# The exposure gate (install-script.md, Steps 8): each unit and the highest
# `systemd-analyze security` exposure it may have.
readonly EXPOSURE_LIMITS=(
  nothomealone.service=2.0
  nothomealone-update.service=1.5
  nothomealone-update-apply.service=3.0
  # An unprivileged user with no capabilities, but with the network git and the build need: 1.4
  # with systemd 255.
  nothomealone-update-git-check.service=2.0
  nothomealone-update-build.service=2.0
  nothomealone-update-switch.service=2.0
)

# What --uninstall removes, as globs (install-script.md, Uninstall); config, key, data and the user
# stay, and so do the unit's drop-ins, which grant the backup target and files folder that data
# names: an install after the uninstall serves them again.
readonly UNINSTALL_PATHS=(
  "$UNIT_DIR/nothomealone*.service"
  "$UNIT_DIR/nothomealone*.timer"
  "$CLI_PATH"
  "$OPT_DIR"
  "$HELPER_DIR"
  "$UPDATE_STATE_DIR"
  "/etc/polkit-1/rules.d/*nothomealone*"
  "/usr/share/polkit-1/rules.d/*nothomealone*"
  "$CADDY_SITE"
)
# What --purge removes as well, before the service user and the build user: git mode's state
# folder, with the clone and a deploy key, stays like the data until then.
readonly PURGE_PATHS=("$CONFIG_DIR" "$DATA_DIR" "$RUN_DIR" "$BUILD_DIR" "$SYSUSERS_FILE" "$UNIT_DIR/$SERVICE_UNIT.d")
readonly PURGE_PHRASE='delete everything'

# Waits for the health endpoint itself, so the shell starts one Node, not one a poll:
# a loop of fetches, one line so the journal and logs show it whole.
readonly HEALTH_SCRIPT='const [url, seconds] = process.argv.slice(1); const deadline = Date.now() + Number(seconds) * 1000; (async () => { for (;;) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) process.exit(0); } catch {} if (Date.now() >= deadline) process.exit(1); await new Promise((resolve) => setTimeout(resolve, 500)); } })();'

# ---------------------------------------------------------------------------------------------------
# Output and small helpers

step() { printf '==> %s\n' "$*"; }
warn() { printf 'install.sh: warning: %s\n' "$*" >&2; }

# Set once an upgrade swapped `current`: every failure after it prints the way back.
ROLLBACK_HINT=""

die() {
  printf 'install.sh: error: %s\n' "$*" >&2
  if [[ -n "$ROLLBACK_HINT" ]]; then printf '%s\n' "$ROLLBACK_HINT" >&2; fi
  exit 1
}
usage_error() {
  printf 'install.sh: %s\nRun it with --help for the options.\n' "$*" >&2
  exit 2
}

# A path on the system, under NOTHOMEALONE_ROOT.
target() { printf '%s%s' "$ROOT" "$1"; }

contains() {
  local wanted="$1" item
  shift
  for item in "$@"; do
    if [[ "$item" == "$wanted" ]]; then return 0; fi
  done
  return 1
}

trim() {
  local text="$1"
  text="${text#"${text%%[![:space:]]*}"}"
  printf '%s' "${text%"${text##*[![:space:]]}"}"
}

# A key's value in a KEY=value file such as os-release or config.env, read without running it:
# comments skipped, one pair of quotes stripped, the last line winning. Empty when missing.
file_value() {
  local file="$1" wanted="$2" line value found=""
  [[ -r "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line=$(trim "$line")
    [[ -n "$line" && "$line" != \#* && "$(trim "${line%%=*}")" == "$wanted" ]] || continue
    value=$(trim "${line#*=}")
    if ((${#value} >= 2)) && [[ "$value" == \"*\" || "$value" == \'*\' ]]; then
      value=${value:1:-1}
    fi
    found="$value"
  done <"$file"
  printf '%s' "$found"
}

# Whether dotted version $1 is at least $2, part by part as numbers.
version_at_least() {
  local -a have want
  local index
  IFS=. read -r -a have <<<"$1"
  IFS=. read -r -a want <<<"$2"
  for index in 0 1 2; do
    local a="${have[index]:-0}" b="${want[index]:-0}"
    [[ "$a" =~ ^[0-9]+$ ]] || return 1
    if ((10#$a > 10#$b)); then return 0; fi
    if ((10#$a < 10#$b)); then return 1; fi
  done
  return 0
}

# Whether semver $1 is older than $2: by major, minor and patch, then a pre-release before its release.
version_older() {
  local a="${1%%+*}" b="${2%%+*}" a_core b_core a_pre b_pre
  a_core=${a%%-*} b_core=${b%%-*}
  a_pre=${a#"$a_core"} b_pre=${b#"$b_core"}
  if [[ "$a_core" != "$b_core" ]]; then
    ! version_at_least "$a_core" "$b_core"
    return
  fi
  [[ -n "$a_pre" && -z "$b_pre" ]] && return 0
  [[ -n "$a_pre" && -n "$b_pre" ]] && pre_release_older "${a_pre#-}" "${b_pre#-}"
}

# Whether pre-release $1 is older than $2, as SemVer orders them: identifier by identifier, as
# numbers when both are numbers (so beta.9 before beta.10), a number before a word, words as text,
# and fewer identifiers before more when the rest are equal.
pre_release_older() {
  local -a a b
  local index
  IFS=. read -r -a a <<<"$1"
  IFS=. read -r -a b <<<"$2"
  for ((index = 0; index < ${#a[@]} && index < ${#b[@]}; index++)); do
    local x="${a[index]}" y="${b[index]}"
    [[ "$x" == "$y" ]] && continue
    if [[ "$x" =~ ^[0-9]+$ && "$y" =~ ^[0-9]+$ ]]; then
      ((10#$x < 10#$y))
    elif [[ "$x" =~ ^[0-9]+$ || "$y" =~ ^[0-9]+$ ]]; then
      [[ "$x" =~ ^[0-9]+$ ]]
    else
      [[ "$x" < "$y" ]]
    fi
    return
  done
  ((${#a[@]} < ${#b[@]}))
}

# ---------------------------------------------------------------------------------------------------
# The terminal. Questions are read from it, never stdin; it is opened once, so answers come in order.

TTY_STATE=closed
ANSWER=""

has_tty() {
  if [[ "$TTY_STATE" == closed ]]; then
    if { exec 3<"$TTY_PATH"; } 2>/dev/null; then TTY_STATE=open; else TTY_STATE=none; fi
  fi
  [[ "$TTY_STATE" == open ]]
}

# Asks on the terminal and sets ANSWER; fails when there is no terminal or it has no more lines.
ask() {
  ANSWER=""
  has_tty || return 1
  printf '%s' "$1" >&2
  IFS= read -r -u 3 ANSWER || return 1
  ANSWER=$(trim "$ANSWER")
}

# ---------------------------------------------------------------------------------------------------
# Options

PUBLIC_ORIGIN=""
ORIGIN_GIVEN=false
LANGUAGE=""
WITH_CADDY=false
ASSUME_YES=false
UNINSTALL=false
PURGE=false
APPLY_UPDATE=false
GIT_REPOSITORY=""
GIT_BRANCH=""
GIT_BRANCHES=""
BRANCHES_GIVEN=false
GIT_GIVEN=false

usage() {
  cat <<'EOF'
Usage: sudo bash installer/install.sh [options]
       sudo bash installer/install.sh --uninstall [--purge]

Installs NotHomeAlone from this release, or upgrades an install to it.

Options:
  --public-origin URL  The address members open, https and no path, such as
                       https://home.example.org (asked on a first install when not given).
  --language pl|en     The default language, Polski or English (asked on a first install; pl).
  --with-caddy         Install Caddy from its signed package repository and serve the public
                       address with an automatic certificate (needs a domain).
  --yes                Ask nothing; fail when something needed is missing.
  --update-from-git URL --branch NAME
                       Git mode, for a test instance: update by building the head of the branch
                       NAME of the repository URL (https://..., ssh://... or git@host:owner/repo)
                       on this server, instead of installing signed releases. NAME is the branch
                       it starts on; Settings > Updates switches branches. First install only;
                       see docs/installation/git-mode.md. Anyone who can push a branch to the
                       repository can run code as root on the instance.
  --branches GLOB      With --update-from-git, the branches Settings may switch to, such as
                       'feature/*' (* matches / too); main is always allowed, and NAME must be
                       main or match. All branches when not given. First install only.
  --uninstall          Remove NotHomeAlone; keep its config, key, data and user.
  --purge              With --uninstall, remove those too (asks you to type a confirmation).
  --apply-update       The update helper's: put the release in place and reload systemd only.
  -h, --help           Show this help.
EOF
}

parse_options() {
  while (($# > 0)); do
    case "$1" in
      --public-origin)
        (($# >= 2)) || usage_error "--public-origin needs a URL."
        PUBLIC_ORIGIN="$2" ORIGIN_GIVEN=true
        shift
        ;;
      --public-origin=*) PUBLIC_ORIGIN="${1#*=}" ORIGIN_GIVEN=true ;;
      --language)
        (($# >= 2)) || usage_error "--language needs pl or en."
        LANGUAGE="$2"
        shift
        ;;
      --language=*) LANGUAGE="${1#*=}" ;;
      --update-from-git)
        (($# >= 2)) || usage_error "--update-from-git needs a repository URL."
        GIT_REPOSITORY="$2" GIT_GIVEN=true
        shift
        ;;
      --update-from-git=*) GIT_REPOSITORY="${1#*=}" GIT_GIVEN=true ;;
      --branch)
        (($# >= 2)) || usage_error "--branch needs a branch name."
        GIT_BRANCH="$2" GIT_GIVEN=true
        shift
        ;;
      --branch=*) GIT_BRANCH="${1#*=}" GIT_GIVEN=true ;;
      --branches)
        (($# >= 2)) || usage_error "--branches needs a glob of branch names."
        GIT_BRANCHES="$2" BRANCHES_GIVEN=true
        shift
        ;;
      --branches=*) GIT_BRANCHES="${1#*=}" BRANCHES_GIVEN=true ;;
      --with-caddy) WITH_CADDY=true ;;
      --yes | -y) ASSUME_YES=true ;;
      --uninstall) UNINSTALL=true ;;
      --purge) PURGE=true ;;
      --apply-update) APPLY_UPDATE=true ;;
      -h | --help)
        usage
        exit 0
        ;;
      *) usage_error "unknown option: $1" ;;
    esac
    shift
  done
  if [[ -n "$LANGUAGE" && "$LANGUAGE" != pl && "$LANGUAGE" != en ]]; then
    usage_error "--language must be pl or en, not \"$LANGUAGE\"."
  fi
  if "$BRANCHES_GIVEN" && ! "$GIT_GIVEN"; then usage_error "--branches goes with --update-from-git and --branch."; fi
  if "$GIT_GIVEN"; then check_git_options; fi
  if "$PURGE" && ! "$UNINSTALL"; then usage_error "--purge goes with --uninstall."; fi
  if "$UNINSTALL" && { "$ORIGIN_GIVEN" || [[ -n "$LANGUAGE" ]] || "$WITH_CADDY" || "$APPLY_UPDATE" || "$GIT_GIVEN"; }; then
    usage_error "--uninstall takes only --purge and --yes."
  fi
  if "$APPLY_UPDATE" && { "$ORIGIN_GIVEN" || [[ -n "$LANGUAGE" ]] || "$WITH_CADDY" || "$GIT_GIVEN"; }; then
    usage_error "--apply-update takes no other option."
  fi
}

valid_branch() {
  [[ "$1" =~ $GIT_BRANCH_PATTERN && "$1" != *..* && "$1" != *//* && "$1" != */ && "$1" != *.lock ]]
}

check_git_options() {
  [[ -n "$GIT_REPOSITORY" && -n "$GIT_BRANCH" ]] || usage_error "--update-from-git and --branch go together."
  [[ "$GIT_REPOSITORY" =~ $GIT_REPOSITORY_PATTERN ]] ||
    usage_error "--update-from-git \"$GIT_REPOSITORY\" is not a repository such as https://github.com/owner/repo.git, ssh://host/owner/repo or git@host:owner/repo.git."
  valid_branch "$GIT_BRANCH" ||
    usage_error "--branch \"$GIT_BRANCH\" is not a branch name: letters, digits and . _ / -, no .., not starting with - or /, 255 characters at most."
  "$BRANCHES_GIVEN" || return 0
  [[ "$GIT_BRANCHES" =~ $GIT_BRANCHES_PATTERN ]] ||
    usage_error "--branches \"$GIT_BRANCHES\" is not a glob of branch names: letters, digits and . _ / -, with * and ?, 255 characters at most."
  branch_allowed "$GIT_BRANCH" ||
    usage_error "--branch \"$GIT_BRANCH\" is not main and doesn't match --branches \"$GIT_BRANCHES\": the instance must start on a branch it may be on."
}

# Whether git mode may be on a branch: main, or one the --branches glob matches, * across / too,
# as update-source.ts's isAllowedBranch does. The glob is left unquoted to match as a pattern.
branch_allowed() {
  # shellcheck disable=SC2053
  [[ "$1" == "$MAIN_BRANCH" || -z "$GIT_BRANCHES" || "$1" == $GIT_BRANCHES ]]
}

# The guarantee, and how NOTHOMEALONE_UPDATE_BRANCHES narrows it: two lines.
git_guarantee() {
  printf '%s\n' "$GIT_GUARANTEE"
  if [[ -n "$GIT_BRANCHES" && "$GIT_BRANCHES" != '*' ]]; then
    printf -- '--branches %s narrows that to the branches it matches; main is always allowed.\n' "$GIT_BRANCHES"
  else
    printf -- '--branches GLOB (NOTHOMEALONE_UPDATE_BRANCHES in config.env) narrows that to the branches it matches; main is always allowed.\n'
  fi
}

# ---------------------------------------------------------------------------------------------------
# Preflight: nothing on the system changes until every check passed.

RELEASE=""
VERSION=""
BUNDLE_ARCH=""
OS_ID=""
PKG_MANAGER=""

bundle_value() {
  local file="$RELEASE/$1"
  [[ -r "$file" ]] || die "this release has no $1: download it again."
  tr -d '[:space:]' <"$file"
}

check_bundle() {
  RELEASE=$(cd "$(dirname "$0")/.." && pwd -P)
  VERSION=$(bundle_value VERSION)
  [[ "$VERSION" =~ $SEMVER_PATTERN ]] || die "this release's VERSION \"$VERSION\" is not a version: download it again."
  BUNDLE_ARCH=$(bundle_value ARCH)
  [[ "$BUNDLE_ARCH" == x64 || "$BUNDLE_ARCH" == arm64 ]] ||
    die "this release's ARCH \"$BUNDLE_ARCH\" is not x64 or arm64: download it again."
  local path
  for path in server/dist/main.js node/bin/node helper/main.js; do
    [[ -f "$RELEASE/$path" ]] || die "this release has no $path: download it again."
  done
}

check_root() {
  [[ "$(id -u)" == 0 ]] || die "run it as root, such as with sudo."
}

# By /etc/os-release's ID and VERSION_ID only, never ID_LIKE: 32-bit Raspberry Pi OS is ID_LIKE=debian
# (docs/installation/research/raspberry-pi-os-release.md, The preflight rule).
check_system() {
  local file id version pretty minimum
  file=$(target /etc/os-release)
  [[ -r "$file" ]] || die "there is no /etc/os-release: install on $SUPPORTED_SYSTEMS."
  id=$(file_value "$file" ID)
  version=$(file_value "$file" VERSION_ID)
  pretty=$(file_value "$file" PRETTY_NAME)
  pretty="${pretty:-${id:-This system}}"
  case "$id" in
    raspbian) die "$RASPBIAN_REFUSAL" ;;
    debian) minimum=12 PKG_MANAGER=apt ;;
    ubuntu) minimum=24.04 PKG_MANAGER=apt ;;
    fedora) minimum=40 PKG_MANAGER=dnf ;;
    rhel | almalinux | rocky) minimum=9 PKG_MANAGER=dnf ;;
    *) die "$pretty is not supported: install on $SUPPORTED_SYSTEMS." ;;
  esac
  [[ -n "$version" ]] ||
    die "$pretty has no VERSION_ID in /etc/os-release, as a testing release has none: install on $SUPPORTED_SYSTEMS."
  version_at_least "$version" "$minimum" || die "$pretty is too old: this needs $id $minimum or newer."
  OS_ID="$id"
}

check_systemd() {
  local answer first version
  answer=$(systemctl --version) || die "systemctl --version failed: this needs systemd $MIN_SYSTEMD or newer."
  first="${answer%%$'\n'*}"
  version=$(awk '{ print $2 }' <<<"$first")
  [[ "$version" =~ ^[0-9]+$ ]] || die "cannot tell the systemd version from \"$first\"."
  ((version >= MIN_SYSTEMD)) || die "systemd $version is too old: this needs systemd $MIN_SYSTEMD or newer."
}

check_libc() {
  local answer
  answer=$(getconf GNU_LIBC_VERSION 2>/dev/null) || answer=""
  [[ "$answer" == glibc\ * ]] ||
    die "this release is built for glibc, and this system's C library is another (such as musl)."
}

# The kernel's architecture by uname, and on apt systems the userland's by dpkg: a 64-bit kernel can run
# a 32-bit userland, which the release's Node can't run on.
check_architecture() {
  local machine kernel_arch debian_arch userland
  machine=$(uname -m)
  case "$machine" in
    x86_64) kernel_arch=x64 debian_arch=amd64 ;;
    aarch64) kernel_arch=arm64 debian_arch=arm64 ;;
    *) die "the $machine architecture is not supported: NotHomeAlone runs on 64-bit x86-64 and arm64 only." ;;
  esac
  [[ "$kernel_arch" == "$BUNDLE_ARCH" ]] ||
    die "this release is for linux-$BUNDLE_ARCH, but this system is linux-$kernel_arch: download nothomealone-$VERSION-linux-$kernel_arch.tar.gz."
  [[ "$PKG_MANAGER" == apt ]] || return 0
  userland=$(dpkg --print-architecture)
  [[ "$userland" != "$debian_arch" ]] || return 0
  case "$userland" in
    armhf | armel | i386)
      die "This system runs a 64-bit kernel with a 32-bit ($userland) userland: install a 64-bit system, such as 64-bit Raspberry Pi OS."
      ;;
  esac
  die "this system's packages are $userland, not $debian_arch: install a 64-bit $debian_arch system."
}

# Available KB on the file system a path is on, or would be on: df of its nearest existing folder.
available_kb() {
  local path
  path=$(target "$1")
  while [[ ! -d "$path" && "$path" != / && "$path" != . ]]; do path=$(dirname "$path"); done
  df -Pk "$path" | awk 'NR == 2 { print $4 }'
}

check_disk_space() {
  local path need have
  for path in "/opt:$MIN_OPT_KB" "/var/lib:$MIN_VAR_LIB_KB"; do
    need="${path#*:}" path="${path%%:*}"
    have=$(available_kb "$path")
    [[ "$have" =~ ^[0-9]+$ ]] || die "cannot tell the free space for $path from df."
    ((have >= need)) ||
      die "$path has $((have / 1024)) MB free; NotHomeAlone needs $((need / 1024)) MB there. Free some space, then run this again."
  done
}

check_no_update_running() {
  local units
  units=$(systemctl list-units --state=active,activating,deactivating,reloading --plain --no-legend \
    'nothomealone-update*.service' 2>/dev/null) || units=""
  [[ -z "$units" ]] ||
    die "an update from Settings is running (${units%% *}): wait for it to end, then run this again."
}

# The common preflight of an install and --apply-update, steps 1 to 7.
check_system_and_release() {
  check_bundle
  check_root
  check_system
  check_systemd
  check_libc
  check_architecture
  check_disk_space
}

# What this run finds installed.
FIRST_INSTALL=true
UPGRADE=false
OLD_VERSION=""

detect_install() {
  [[ ! -e "$(target "$CONFIG_FILE")" ]] || FIRST_INSTALL=false
  local current
  current=$(target "$OPT_DIR/current")
  [[ -L "$current" ]] || return 0
  UPGRADE=true
  OLD_VERSION=$(tr -d '[:space:]' <"$current/VERSION" 2>/dev/null) || OLD_VERSION=""
  [[ -n "$OLD_VERSION" ]] || OLD_VERSION=$(basename "$(readlink "$current")")
}

origin_host() {
  local rest="${1#https://}"
  if [[ "$rest" == \[* ]]; then printf '%s' "${rest%%]*}]"; else printf '%s' "${rest%%:*}"; fi
}

origin_port() {
  local rest="${1#https://}" host
  host=$(origin_host "$1")
  rest="${rest#"$host"}"
  printf '%s' "${rest#:}"
}

# A trailing slash is the one path accepted, and dropped: browsers show the origin with one.
normalise_origin() { printf '%s' "${1%/}"; }

valid_origin() {
  [[ "$1" =~ $ORIGIN_PATTERN ]] || return 1
  local port
  port=$(origin_port "$1")
  [[ -z "$port" ]] || ((10#$port >= 1 && 10#$port <= 65535))
}

choose_origin() {
  if "$ORIGIN_GIVEN"; then
    PUBLIC_ORIGIN=$(normalise_origin "$PUBLIC_ORIGIN")
    valid_origin "$PUBLIC_ORIGIN" ||
      die "--public-origin \"$PUBLIC_ORIGIN\" is not an https origin such as https://home.example.org (no path)."
    return
  fi
  "$ASSUME_YES" && die "--yes needs --public-origin https://<host> on a first install."
  has_tty || die "no terminal to ask the public address on: pass --public-origin https://<host>."
  while true; do
    ask "Public address members open, such as https://home.example.org: " ||
      die "no public address given: pass --public-origin https://<host>."
    PUBLIC_ORIGIN=$(normalise_origin "$ANSWER")
    valid_origin "$PUBLIC_ORIGIN" && return
    warn "\"$PUBLIC_ORIGIN\" is not an https origin such as https://home.example.org (no path)."
  done
}

choose_language() {
  [[ -z "$LANGUAGE" ]] || return 0
  LANGUAGE="$DEFAULT_LANGUAGE"
  if "$ASSUME_YES" || ! has_tty; then return; fi
  while true; do
    ask "Default language, pl (Polski) or en (English) [$DEFAULT_LANGUAGE]: " || return 0
    case "$ANSWER" in
      "") return ;;
      pl | en)
        LANGUAGE="$ANSWER"
        return
        ;;
    esac
    warn "\"$ANSWER\" is not pl or en."
  done
}

# Step 9 of the preflight: the settings a first install writes. An upgrade keeps config.env's.
choose_settings() {
  if ! "$FIRST_INSTALL"; then
    if "$ORIGIN_GIVEN" || [[ -n "$LANGUAGE" ]]; then
      warn "--public-origin and --language are only used on a first install, and ignored now: change them in $CONFIG_FILE, then run sudo systemctl restart nothomealone."
    fi
    PUBLIC_ORIGIN=$(file_value "$(target "$CONFIG_FILE")" PUBLIC_ORIGIN)
    return
  fi
  choose_origin
  choose_language
}

# Where updates come from (docs/installation/git-mode.md): a first install takes the options, and
# any other run config.env's, which only root changes; an upgrade never switches the mode.
GIT_MODE=false

choose_update_source() {
  if "$FIRST_INSTALL"; then
    GIT_MODE="$GIT_GIVEN"
    if "$GIT_MODE"; then
      local line
      while IFS= read -r line; do warn "git mode: $line"; done < <(git_guarantee)
    fi
    return
  fi
  # Which branches may be chosen decides who can run code as root here: root's to change in
  # config.env, never an update's.
  if "$BRANCHES_GIVEN"; then
    die "--branches is only used on a first install: change NOTHOMEALONE_UPDATE_BRANCHES in $CONFIG_FILE instead (docs/installation/git-mode.md). Nothing was changed."
  fi
  if "$GIT_GIVEN"; then
    warn "--update-from-git and --branch are only used on a first install, and ignored now: the update source is root's to change in $CONFIG_FILE (docs/installation/git-mode.md)."
  fi
  if [[ "$(file_value "$(target "$CONFIG_FILE")" NOTHOMEALONE_UPDATE_SOURCE)" == git ]]; then GIT_MODE=true; fi
}

# A build runs beside the app: refused under 2 GiB of memory plus swap even with --yes, as the OOM
# killer would end it, and under 4 GiB free in /var/lib, where the clone and the build go.
check_build_resources() {
  "$GIT_MODE" || return 0
  local meminfo memory swap total have
  meminfo=$(target /proc/meminfo)
  memory=$(awk '$1 == "MemTotal:" { print $2 }' "$meminfo" 2>/dev/null) || memory=""
  swap=$(awk '$1 == "SwapTotal:" { print $2 }' "$meminfo" 2>/dev/null) || swap=""
  [[ "$memory" =~ ^[0-9]+$ ]] || die "cannot tell the memory from /proc/meminfo. Nothing was changed."
  [[ "$swap" =~ ^[0-9]+$ ]] || swap=0
  total=$((memory + swap))
  ((total >= MIN_BUILD_MEMORY_KB)) ||
    die "git mode builds the branch on this server, which needs 2 GiB of memory plus swap, and this one has $((total / 1024)) MB. Add memory or swap, then run this again. Nothing was changed."
  ((total >= LOW_BUILD_MEMORY_KB)) ||
    warn "this server has $((total / 1024)) MB of memory plus swap: under 4 GiB a build may be slow, or run out of memory."
  have=$(available_kb /var/lib)
  [[ "$have" =~ ^[0-9]+$ ]] || die "cannot tell the free space for /var/lib from df."
  ((have >= MIN_BUILD_VAR_LIB_KB)) ||
    die "/var/lib has $((have / 1024)) MB free; git mode needs $((MIN_BUILD_VAR_LIB_KB / 1024)) MB there to build. Free some space, then run this again. Nothing was changed."
}

# Caddy gets a certificate for a domain on port 443 only.
caddy_can_serve() {
  local host port
  valid_origin "$1" || return 1
  host=$(origin_host "$1")
  port=$(origin_port "$1")
  [[ -z "$port" || "$port" == 443 ]] || return 1
  [[ "$host" != \[* && ! "$host" =~ ^[0-9.]+$ ]] || return 1
  [[ "${host,,}" != localhost && "${host,,}" != *.localhost ]]
}

check_caddy_origin() {
  "$WITH_CADDY" || return 0
  caddy_can_serve "$PUBLIC_ORIGIN" ||
    die "--with-caddy needs a public address with a domain on port 443, such as https://home.example.org, not \"$PUBLIC_ORIGIN\". Without a domain, see the Tailscale guide."
}

confirm_downgrade() {
  "$UPGRADE" && version_older "$VERSION" "$OLD_VERSION" || return 0
  local beta=""
  [[ "${OLD_VERSION%%+*}" == *-* ]] &&
    beta=" $OLD_VERSION is a pre-release, and a database that ran a beta may hold changes no older release knows."
  warn "$VERSION is older than $OLD_VERSION, which is installed now, and the database may already be migrated past what $VERSION knows.$beta To go back to the data from before the update instead, answer no, stop the service (sudo systemctl stop nothomealone), run this installer again with --apply-update, then restore the snapshot taken before the update (sudo nothomealone restore <snapshot>)."
  "$ASSUME_YES" && return 0
  has_tty || die "no terminal to confirm going back to $VERSION on: run with --yes. Nothing was changed."
  ask "Go back from $OLD_VERSION to $VERSION? [y/N] " || ANSWER=""
  [[ "$ANSWER" =~ ^[Yy]([Ee][Ss])?$ ]] || die "not confirmed; nothing was changed."
}

# ---------------------------------------------------------------------------------------------------
# Files

make_dir() {
  local path owner="$2" mode="$3"
  path=$(target "$1")
  install -d -m "$mode" -- "$path"
  chmod "$mode" -- "$path"
  chown "$owner" -- "$path"
}

put_file() {
  local source="$1" path owner="$3" mode="$4"
  path=$(target "$2")
  install -D -m "$mode" -- "$source" "$path"
  chown "$owner" -- "$path"
}

install_service_user() {
  step "Creating the service user $SERVICE_USER"
  put_file "$RELEASE/deploy/sysusers/nothomealone.conf" "$SYSUSERS_FILE" root:root 0644
  local manual
  manual=$(target "$MANUAL_SYSUSERS_FILE")
  if [[ -f "$manual" ]]; then
    if cmp -s -- "$manual" "$(target "$SYSUSERS_FILE")"; then
      rm -f -- "$manual"
    else
      warn "$MANUAL_SYSUSERS_FILE differs from $SYSUSERS_FILE and overrides it; remove it unless you changed it on purpose."
    fi
  fi
  # Under --apply-update /etc/passwd is read-only to the helper, and the user is there already.
  if "$APPLY_UPDATE" && id -u "$SERVICE_USER" >/dev/null 2>&1; then return; fi
  systemd-sysusers "$SYSUSERS_FILE"
}

# The folder renamed into /opt/nothomealone/<version>; empty when this installer runs from there.
STAGED=""

remove_staged() {
  if [[ -n "$STAGED" && -d "$STAGED" ]]; then rm -rf -- "$STAGED"; fi
}

# Copies the release beside the others, root's and writable by nobody else, while the service still runs.
# Rerunning an installed release's own installer (a rollback) uses that folder as it is.
stage_release() {
  local opt installed
  make_dir "$OPT_DIR" root:root 0755
  opt=$(target "$OPT_DIR")
  installed="$opt/$VERSION"
  if [[ -d "$installed" && "$(cd "$installed" && pwd -P)" == "$RELEASE" ]]; then
    step "Using $OPT_DIR/$VERSION as it is"
    return
  fi
  step "Copying release $VERSION to $OPT_DIR/$VERSION"
  STAGED="$opt/.$VERSION.partial"
  trap remove_staged EXIT
  rm -rf -- "$STAGED"
  cp -a -- "$RELEASE" "$STAGED"
  chown -R -h root:root "$STAGED"
  chmod -R u+rwX,go+rX,go-w -- "$STAGED"
}

place_release() {
  [[ -n "$STAGED" ]] || return 0
  local installed old
  installed=$(target "$OPT_DIR/$VERSION")
  old="$(target "$OPT_DIR")/.$VERSION.old"
  if [[ -e "$installed" ]]; then
    rm -rf -- "$old"
    mv -T -- "$installed" "$old"
    mv -T -- "$STAGED" "$installed"
    rm -rf -- "$old"
  else
    mv -T -- "$STAGED" "$installed"
  fi
  STAGED=""
}

# Replaces a symlink in one rename, so it never is missing.
swap_link() {
  local link_target="$1" link="$2"
  rm -f -- "$link.tmp-$$"
  ln -s -- "$link_target" "$link.tmp-$$"
  mv -T -- "$link.tmp-$$" "$link"
}

switch_current() {
  local opt previous=""
  opt=$(target "$OPT_DIR")
  [[ -L "$opt/current" ]] && previous=$(basename "$(readlink "$opt/current")")
  if [[ -n "$previous" && "$previous" != "$VERSION" ]]; then swap_link "$previous" "$opt/previous"; fi
  swap_link "$VERSION" "$opt/current"
}

# Keeps the releases `current` and `previous` point at; removes the others and any half-made copy.
prune_releases() {
  local opt entry name keep_current keep_previous=""
  opt=$(target "$OPT_DIR")
  keep_current=$(readlink "$opt/current")
  [[ -L "$opt/previous" ]] && keep_previous=$(readlink "$opt/previous")
  for entry in "$opt"/* "$opt"/.*; do
    name=$(basename "$entry")
    case "$name" in . | .. | current | previous) continue ;; esac
    if [[ "$name" == "$keep_current" || "$name" == "$keep_previous" ]]; then continue; fi
    step "Removing $OPT_DIR/$name"
    rm -rf -- "$entry"
  done
}

install_release() {
  place_release
  switch_current
  prune_releases
}

# 32 bytes, made once and never overwritten: a key an install by hand left in the data folder is
# copied (it seals the second factors already there), else it comes from the kernel.
create_secret_key() {
  make_dir "$CREDENTIALS_DIR" root:root 0700
  local key manual temporary
  key=$(target "$SECRET_KEY_FILE")
  if [[ -e "$key" ]]; then
    step "Keeping the secret key $SECRET_KEY_FILE"
    return
  fi
  manual=$(target "$MANUAL_SECRET_KEY_FILE")
  temporary=$(mktemp "$(dirname "$key")/.secret.key.XXXXXX")
  if [[ -f "$manual" ]] && (($(wc -c <"$manual") == SECRET_KEY_BYTES)); then
    step "Copying the secret key $MANUAL_SECRET_KEY_FILE to $SECRET_KEY_FILE"
    cat -- "$manual" >"$temporary"
  else
    step "Creating the secret key $SECRET_KEY_FILE"
    head -c "$SECRET_KEY_BYTES" /dev/urandom >"$temporary"
  fi
  chmod 0600 -- "$temporary"
  # ln refuses a name that exists, so a key made meanwhile is never replaced.
  if ! ln -- "$temporary" "$key" 2>/dev/null; then
    rm -f -- "$temporary"
    die "$SECRET_KEY_FILE appeared while installing; nothing was overwritten. Run this again."
  fi
  rm -f -- "$temporary"
  chown root:root -- "$key"
}

write_config() {
  local config temporary
  config=$(target "$CONFIG_FILE")
  if [[ -e "$config" ]]; then
    step "Keeping the settings in $CONFIG_FILE"
    return
  fi
  step "Writing the settings to $CONFIG_FILE"
  temporary=$(mktemp "$(dirname "$config")/.config.env.XXXXXX")
  cat >"$temporary" <<EOF
# NotHomeAlone's settings (docs/installation/install-script.md). After a change, run
#   sudo systemctl restart nothomealone
# The address members open: https, no path.
PUBLIC_ORIGIN=$PUBLIC_ORIGIN
# The language for members who haven't chosen one: pl (Polski) or en (English).
DEFAULT_LANGUAGE=$LANGUAGE
# The port on 127.0.0.1 the reverse proxy sends requests to.
# LISTEN_PORT=$DEFAULT_PORT
# How much goes to the journal: error, warn, info or debug.
# LOG_LEVEL=info
# Whether the server looks for a new release every 6 hours; false for no requests to GitHub.
# UPDATE_CHECK=true
# Hosts in the home network that outside calendars may be fetched from, such as nas.local,192.168.1.5:5232; none by default.
# CALENDAR_HOME_NETWORK_HOSTS=
# Demo mode, only for a public server an app store's reviewers sign in to: no admin needs a second factor (docs/guides/demo-mode.md). Never with real family data.
# DEMO_MODE=false
EOF
  if "$GIT_MODE"; then
    cat >>"$temporary" <<EOF
# Where updates come from: the head of this branch, built on this server (git mode, a test instance;
# docs/installation/git-mode.md). Only root changes these lines; nothing in the app or its API does.
NOTHOMEALONE_UPDATE_SOURCE=git
NOTHOMEALONE_UPDATE_REPOSITORY=$GIT_REPOSITORY
NOTHOMEALONE_UPDATE_BRANCH=$GIT_BRANCH
# The branches Settings > Updates may switch to, a glob (* matches / too); main is always allowed.
# NOTHOMEALONE_UPDATE_BRANCH is the branch the instance started on. Anyone who can push a branch
# this matches can run code as root on this instance.
EOF
    if "$BRANCHES_GIVEN"; then
      printf 'NOTHOMEALONE_UPDATE_BRANCHES=%s\n' "$GIT_BRANCHES" >>"$temporary"
    else
      printf '# NOTHOMEALONE_UPDATE_BRANCHES=*\n' >>"$temporary"
    fi
  else
    cat >>"$temporary" <<'EOF'
# Where updates come from: signed releases, or on a test instance the head of a branch, built on this
# server (git mode, docs/installation/git-mode.md). Only root changes these lines; nothing in the app or its API does.
# NOTHOMEALONE_UPDATE_SOURCE=release
# NOTHOMEALONE_UPDATE_REPOSITORY=https://github.com/<owner>/<repository>.git
# NOTHOMEALONE_UPDATE_BRANCH=main
# NOTHOMEALONE_UPDATE_BRANCHES=*
EOF
  fi
  chmod 0640 -- "$temporary"
  mv -T -- "$temporary" "$config"
  chown "root:$SERVICE_USER" -- "$config"
}

# The units this release ships; the installer owns nothomealone* unit files by name, so one the release
# no longer ships goes. Drop-in folders are the admin's, such as the backup target's, and stay.
install_units() {
  local unit name
  local -a shipped=()
  step "Installing the units in $UNIT_DIR"
  for unit in "$RELEASE"/deploy/systemd/*.service "$RELEASE"/deploy/systemd/*.timer; do
    name=$(basename "$unit")
    shipped+=("$name")
    put_file "$unit" "$UNIT_DIR/$name" root:root 0644
  done
  for unit in "$(target "$UNIT_DIR")"/nothomealone*; do
    [[ -f "$unit" && ! -L "$unit" ]] || continue
    name=$(basename "$unit")
    contains "$name" "${shipped[@]}" && continue
    step "Removing $UNIT_DIR/$name, which this release doesn't ship"
    rm -f -- "$unit"
  done
}

install_cli_and_data_dirs() {
  put_file "$RELEASE/deploy/bin/nothomealone" "$CLI_PATH" root:root 0755
  make_dir "$DATA_DIR" "$SERVICE_USER:$SERVICE_USER" 0700
  make_dir "$UPDATES_DIR" "$SERVICE_USER:$SERVICE_USER" 0700
}

# ---------------------------------------------------------------------------------------------------
# The update helper (docs/installation/updates-and-backups.md#the-helper-service): its code, its state
# folder and the polkit rule that lets the service user start its verify unit.

# polkit decides who may start a unit; without it, only root can, and updates from Settings can't
# start. The helper's own run only warns: its sandbox can't install packages, nor make polkit's folder.
POLKIT_MISSING=false

install_polkit() {
  if pkcheck --version >/dev/null 2>&1; then
    # /etc is read-only to the helper but for the rules folder, when it is there to bind.
    if "$APPLY_UPDATE" && [[ ! -d "$(target "${POLKIT_RULE%/*}")" ]]; then
      POLKIT_MISSING=true
      warn "${POLKIT_RULE%/*} is missing, so updates from Settings can't start: run sudo nothomealone update-from-ui on."
    fi
    return
  fi
  if "$APPLY_UPDATE"; then
    POLKIT_MISSING=true
    warn "polkit is not installed, so updates from Settings can't start: install it (polkitd on Debian and Ubuntu, polkit on Fedora and RHEL)."
    return
  fi
  step "Installing polkit, which lets the app start the update helper"
  local failed="installing polkit failed; see the messages above. Nothing was changed: install it, then run this again."
  case "$PKG_MANAGER" in
    apt)
      DEBIAN_FRONTEND=noninteractive apt-get update -q || die "$failed"
      DEBIAN_FRONTEND=noninteractive apt-get install -y -q polkitd || die "$failed"
      ;;
    dnf) dnf install -y -q polkit || die "$failed" ;;
  esac
}

# Git mode's check and build fetch the branch with git. The helper's own run only warns, as
# install_polkit does: its sandbox can't install packages.
install_git() {
  "$GIT_MODE" || return 0
  if git --version >/dev/null 2>&1; then return; fi
  if "$APPLY_UPDATE"; then
    warn "git is not installed, so git mode can't check or build the branch: install it (the git package)."
    return
  fi
  step "Installing git, which git mode fetches the branch with"
  local failed="installing git failed; see the messages above. Nothing was changed: install it, then run this again."
  case "$PKG_MANAGER" in
    apt)
      DEBIAN_FRONTEND=noninteractive apt-get update -q || die "$failed"
      DEBIAN_FRONTEND=noninteractive apt-get install -y -q git || die "$failed"
      ;;
    dnf) dnf install -y -q git || die "$failed" ;;
  esac
}

# Copied beside the old code and renamed over it, so root never runs a half-copied helper.
install_helper_code() {
  local helper staged old
  step "Installing the update helper in $HELPER_CODE_DIR"
  make_dir "$HELPER_DIR" root:root 0755
  helper=$(target "$HELPER_CODE_DIR")
  staged="$(target "$HELPER_DIR")/.helper.partial"
  old="$(target "$HELPER_DIR")/.helper.old"
  rm -rf -- "$staged" "$old"
  cp -R -- "$RELEASE/helper" "$staged"
  find "$staged" -type d -exec chmod 0755 -- {} +
  find "$staged" -type f -exec chmod 0644 -- {} +
  chown -R root:root -- "$staged"
  if [[ -e "$helper" ]]; then mv -T -- "$helper" "$old"; fi
  mv -T -- "$staged" "$helper"
  rm -rf -- "$old"
}

updates_from_ui_on() { [[ ! -e "$(target "$UPDATE_SWITCH_MARKER")" ]]; }

# The rule polkit reads is there only while updates from Settings are on, so an upgrade keeps "off".
install_polkit_rule() {
  put_file "$RELEASE/deploy/polkit/$POLKIT_RULE_NAME" "$POLKIT_RULE_SOURCE" root:root 0644
  if "$POLKIT_MISSING"; then
    return
  elif updates_from_ui_on; then
    put_file "$RELEASE/deploy/polkit/$POLKIT_RULE_NAME" "$POLKIT_RULE" root:root 0644
  else
    step "Leaving updates from Settings off, as $UPDATE_SWITCH_MARKER says"
    rm -f -- "$(target "$POLKIT_RULE")"
  fi
}

install_update_helper() {
  install_helper_code
  install_polkit_rule
  make_dir "$UPDATE_STATE_DIR" root:root 0755
}

# Git mode's state folder, as the units' StateDirectory= makes it: the build user's, which the
# service user reads through the group and can't write. The helper's run can't write /var/lib, and
# leaves it to systemd.
install_build_dir() {
  "$GIT_MODE" && ! "$APPLY_UPDATE" || return 0
  make_dir "$BUILD_DIR" "$BUILD_USER:$BUILD_USER" 0750
  write_selected_branch
}

# A first install's selected-branch: the branch it starts on, the build user's as its units write
# it. From then on only those units write it; an upgrade leaves it, and the git check writes it from
# config.env's NOTHOMEALONE_UPDATE_BRANCH when it is missing.
write_selected_branch() {
  "$FIRST_INSTALL" || return 0
  local file temporary
  file=$(target "$SELECTED_BRANCH_FILE")
  temporary=$(mktemp "$(dirname "$file")/.selected-branch.XXXXXX")
  printf '%s\n' "$GIT_BRANCH" >"$temporary"
  chmod 0640 -- "$temporary"
  mv -T -- "$temporary" "$file"
  chown "$BUILD_USER:$BUILD_USER" -- "$file"
}

install_system_files() {
  make_dir "$CONFIG_DIR" "root:$SERVICE_USER" 0750
  write_config
  create_secret_key
  install_units
  install_cli_and_data_dirs
  install_update_helper
  install_build_dir
}

listen_port() {
  local port
  port=$(file_value "$(target "$CONFIG_FILE")" LISTEN_PORT)
  [[ "$port" =~ ^[0-9]{1,5}$ ]] || port="$DEFAULT_PORT"
  printf '%s' "$port"
}

# ---------------------------------------------------------------------------------------------------
# Checks: the layout audit and the exposure gate. Either failing fails the install.

# install-script.md's Paths table, one row each: path, owner:group, mode (- for a symlink), kind
# (d folder, f file, l symlink; ending in ? when it may be missing).
layout_rows() {
  cat <<EOF
$OPT_DIR root:root 755 d
$OPT_DIR/$VERSION root:root 755 d
$OPT_DIR/current root:root - l
$CLI_PATH root:root 755 f
$HELPER_DIR root:root 755 d
$HELPER_CODE_DIR root:root 755 d
$HELPER_CODE_DIR/main.js root:root 644 f
$POLKIT_RULE_SOURCE root:root 644 f
$SYSUSERS_FILE root:root 644 f
$CONFIG_DIR root:$SERVICE_USER 750 d
$CONFIG_FILE root:$SERVICE_USER 640 f
$CREDENTIALS_DIR root:root 700 d
$SECRET_KEY_FILE root:root 600 f
$DATA_DIR $SERVICE_USER:$SERVICE_USER 700 d
$DATA_DIR/db $SERVICE_USER:$SERVICE_USER 700 d?
$DATA_DIR/files $SERVICE_USER:$SERVICE_USER 700 d?
$DATA_DIR/files-incoming $SERVICE_USER:$SERVICE_USER 700 d?
$DATA_DIR/backups $SERVICE_USER:$SERVICE_USER 700 d?
$UPDATES_DIR $SERVICE_USER:$SERVICE_USER 700 d
$UPDATE_STATE_DIR root:root 755 d
$RUN_DIR $SERVICE_USER:$SERVICE_USER 700 d?
$UNIT_DIR/$SERVICE_UNIT root:root 644 f
$UNIT_DIR/nothomealone-update.service root:root 644 f
$UNIT_DIR/nothomealone-update-apply.service root:root 644 f
$UNIT_DIR/$GIT_CHECK_UNIT root:root 644 f
$UNIT_DIR/$BUILD_UNIT root:root 644 f
$UNIT_DIR/$SWITCH_UNIT root:root 644 f
EOF
  if "$GIT_MODE"; then
    local kind=d
    "$APPLY_UPDATE" && kind='d?'
    printf '%s %s:%s 750 %s\n' "$BUILD_DIR" "$BUILD_USER" "$BUILD_USER" "$kind"
  fi
  if updates_from_ui_on && ! "$POLKIT_MISSING"; then printf '%s root:root 644 f\n' "$POLKIT_RULE"; fi
}

PROBLEMS=0
problem() {
  warn "$*"
  PROBLEMS=$((PROBLEMS + 1))
}

audit_row() {
  local path="$1" owner="$2" mode="$3" kind="$4" file optional=false actual_owner actual_mode actual_kind
  file=$(target "$path")
  [[ "$kind" == *\? ]] && optional=true kind="${kind%\?}"
  if [[ ! -e "$file" && ! -L "$file" ]]; then
    "$optional" || problem "$path is missing."
    return 0
  fi
  read -r actual_owner actual_mode actual_kind <<<"$(stat -c '%U:%G %a %F' -- "$file")"
  case "$kind" in
    d) [[ "$actual_kind" == directory ]] || problem "$path is a $actual_kind, not a folder." ;;
    f) [[ "$actual_kind" == regular*file ]] || problem "$path is a $actual_kind, not a file." ;;
    l) [[ "$actual_kind" == "symbolic link" ]] || problem "$path is a $actual_kind, not a symlink." ;;
  esac
  [[ "$actual_owner" == "$owner" ]] || problem "$path belongs to $actual_owner, not $owner."
  [[ "$mode" == - || "$actual_mode" == "$mode" ]] || problem "$path has mode $actual_mode, not $mode."
}

# Nothing in the release may be writable or owned by anyone but root: the service runs its code.
audit_release_tree() {
  local tree path
  tree=$(target "$OPT_DIR/$VERSION")
  while IFS= read -r -d '' path; do
    problem "${path#"$ROOT"} is writable by its group or others."
  done < <(find "$tree" ! -type l -perm /022 -print0)
  while IFS= read -r path; do
    problem "${path#"$ROOT"} does not belong to root."
  done < <(find "$tree" ! -type l -print0 | xargs -0 -r stat -c '%U %n' -- | awk '$1 != "root" { sub(/^[^ ]+ /, ""); print }')
}

# root runs the helper's code: every file root's 0644, every folder root's 0755, and nothing else.
audit_helper_tree() {
  local tree path
  tree=$(target "$HELPER_DIR")
  while IFS= read -r -d '' path; do
    problem "${path#"$ROOT"} is not a file with mode 644 or a folder with mode 755."
  done < <(find "$tree" \( \( -type f ! -perm 0644 \) -o \( -type d ! -perm 0755 \) -o \( ! -type f ! -type d \) \) -print0)
  while IFS= read -r path; do
    problem "${path#"$ROOT"} does not belong to root:root."
  done < <(find "$tree" -print0 | xargs -0 -r stat -c '%U:%G %n' -- | awk '$1 != "root:root" { sub(/^[^ ]+ /, ""); print }')
}

audit_layout() {
  step "Checking the owner and mode of every installed path"
  local row_path owner mode kind size
  PROBLEMS=0
  while read -r row_path owner mode kind; do
    audit_row "$row_path" "$owner" "$mode" "$kind"
  done < <(layout_rows)
  audit_release_tree
  audit_helper_tree
  size=$(wc -c <"$(target "$SECRET_KEY_FILE")" 2>/dev/null) || size=0
  ((size == SECRET_KEY_BYTES)) || problem "$SECRET_KEY_FILE holds $size bytes, not $SECRET_KEY_BYTES."
  ((PROBLEMS == 0)) || die "$PROBLEMS path(s) don't have the owner, mode or kind docs/installation/install-script.md lists."
}

check_exposure() {
  local entry unit limit report level
  for entry in "${EXPOSURE_LIMITS[@]}"; do
    unit="${entry%%=*}" limit="${entry#*=}"
    step "Checking $unit's sandbox (systemd-analyze security, exposure $limit or less)"
    [[ -f "$(target "$UNIT_DIR/$unit")" ]] || die "$UNIT_DIR/$unit is missing."
    report=$(systemd-analyze security --offline=yes --no-pager "$UNIT_DIR/$unit" 2>&1) || true
    level=$(sed -nE 's/.*Overall exposure level for [^:]*: ([0-9]+(\.[0-9]+)?).*/\1/p' <<<"$report" | tail -n 1)
    [[ -n "$level" ]] || die "systemd-analyze security gave no exposure level for $unit: $report"
    awk -v level="$level" -v limit="$limit" 'BEGIN { exit !(level <= limit) }' ||
      die "$unit's exposure is $level, above $limit: was the unit or a drop-in changed?"
  done
}

run_checks() {
  audit_layout
  check_exposure
}

# ---------------------------------------------------------------------------------------------------
# The service

# Before anything is stopped, the staged release checks the database the service runs on against
# its own migration journal and the running release's (the wrapper's check-migrations, which runs it
# read-only as the service user): a tag the new release lacks would have it run a renumbered
# migration again (migrations-missing), and one the running release lacks would stop it restoring
# its own pre-update snapshot (rollback-unsafe). The release in /opt/nothomealone is checked, not
# $RELEASE, which the service user may not reach.
check_migrations() {
  local release="$OPT_DIR/$VERSION" status=0
  [[ -z "$STAGED" ]] || release="${STAGED#"$ROOT"}"
  step "Checking the database's migrations against $VERSION and $OLD_VERSION"
  bash "$RELEASE/deploy/bin/nothomealone" check-migrations "$release" || status=$?
  ((status == 0)) && return
  remove_staged
  die "$VERSION can't update this database (check-migrations exit $status; see the lines above), so nothing was updated and $OLD_VERSION keeps running."
}

SNAPSHOT=""

stop_service() {
  step "Stopping $SERVICE_UNIT"
  systemctl stop "$SERVICE_UNIT"
}

# The snapshot a rollback restores, taken by the release installed now: this release's wrapper runs
# /opt/nothomealone/current's Node and cli.js, which still are the old ones, as the new one would
# migrate. A release from before --pre-update answers 2 (usage), and the upgrade goes on without one.
take_pre_update_snapshot() {
  step "Taking a snapshot with $OLD_VERSION before the update"
  local output status=0
  output=$(bash "$RELEASE/deploy/bin/nothomealone" backup --pre-update) || status=$?
  [[ -z "$output" ]] || printf '%s\n' "$output"
  if ((status == 2)); then
    warn "$OLD_VERSION can't take a snapshot before an update (backup --pre-update); going on without one."
    return
  fi
  if ((status != 0)); then
    remove_staged
    systemctl start "$SERVICE_UNIT" || true
    die "the snapshot before the update failed (exit $status), so nothing was updated and $OLD_VERSION is started again. See the messages above and journalctl -u nothomealone."
  fi
  SNAPSHOT=$(awk 'NF { last = $0 } END { print last }' <<<"$output")
}

reload_systemd() {
  step "Reloading systemd"
  systemctl daemon-reload
}

# The way back after `current` was swapped. The previous release goes in place first and the restore
# comes last: the restore starts `current`, and a newer release would migrate the restored data again.
set_rollback_hint() {
  ROLLBACK_HINT=$(
    printf 'To roll back to %s with the data from before the update:\n' "$OLD_VERSION"
    printf '  sudo systemctl stop nothomealone\n'
    printf '  sudo bash %s/previous/installer/install.sh --apply-update\n' "$OPT_DIR"
    printf '  sudo nothomealone restore %s' "${SNAPSHOT:-<the snapshot taken before the update>}"
  )
}

fail_start() {
  die "$1"$'\n''See why with: sudo journalctl -u nothomealone -n 100'
}

start_service() {
  local port node
  port=$(listen_port)
  node=$(target "$OPT_DIR/$VERSION/node/bin/node")
  step "Starting $SERVICE_UNIT"
  systemctl start "$SERVICE_UNIT" || fail_start "$SERVICE_UNIT did not start."
  "$node" -e "$HEALTH_SCRIPT" "http://127.0.0.1:$port/api/v1/health" "$HEALTH_SECONDS" ||
    fail_start "$SERVICE_UNIT did not answer http://127.0.0.1:$port/api/v1/health within $HEALTH_SECONDS seconds."
}

# ---------------------------------------------------------------------------------------------------
# Caddy (docs/installation/decisions/0010-outside-access.md), from its signed package repository with
# the key the release pins, and NotHomeAlone's own site file; other sites are never touched.

CADDY_IN_USE=false

add_caddy_apt_repository() {
  put_file "$RELEASE/deploy/keys/caddy/caddy-stable-archive-keyring.gpg" "$CADDY_APT_KEYRING" root:root 0644
  local sources
  sources=$(target "$CADDY_APT_SOURCES")
  install -d -m 0755 -- "$(dirname "$sources")"
  cat >"$sources" <<EOF
Types: deb
URIs: https://dl.cloudsmith.io/public/caddy/stable/deb/debian
Suites: any-version
Components: main
Signed-By: $CADDY_APT_KEYRING
EOF
  chmod 0644 -- "$sources"
  DEBIAN_FRONTEND=noninteractive apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q caddy
}

add_caddy_dnf_repository() {
  put_file "$RELEASE/deploy/keys/caddy/caddy-copr.asc" "$CADDY_DNF_KEY" root:root 0644
  local repo chroot=epel
  [[ "$OS_ID" == fedora ]] && chroot=fedora
  repo=$(target "$CADDY_DNF_REPO")
  install -d -m 0755 -- "$(dirname "$repo")"
  # shellcheck disable=SC2016 # $releasever and $basearch are dnf's.
  printf '[caddy]\nname=Caddy from the @caddy/caddy COPR\nbaseurl=https://download.copr.fedorainfracloud.org/results/@caddy/caddy/%s-$releasever-$basearch/\ntype=rpm-md\nenabled=1\ngpgcheck=1\nrepo_gpgcheck=0\ngpgkey=file://%s\nskip_if_unavailable=False\n' \
    "$chroot" "$CADDY_DNF_KEY" >"$repo"
  chmod 0644 -- "$repo"
  dnf install -y -q caddy
}

write_caddy_site() {
  local template site text
  template="$RELEASE/deploy/proxy/caddy-site.caddyfile"
  site=$(target "$CADDY_SITE")
  text=$(<"$template")
  text="${text//@@DOMAIN@@/$(origin_host "$PUBLIC_ORIGIN")}"
  text="${text//@@PORT@@/$(listen_port)}"
  install -d -m 0755 -- "$(dirname "$site")"
  printf '%s\n' "$text" >"$site"
  chmod 0644 -- "$site"
}

# The one line the installer adds to the Caddyfile, once; every other line stays.
add_caddy_import() {
  local caddyfile
  caddyfile=$(target "$CADDY_FILE")
  if [[ -f "$caddyfile" ]] && grep -qF -- "$CADDY_IMPORT" "$caddyfile"; then return; fi
  install -d -m 0755 -- "$(dirname "$caddyfile")"
  if [[ -s "$caddyfile" && "$(tail -c 1 -- "$caddyfile")" != "" ]]; then printf '\n' >>"$caddyfile"; fi
  printf '%s\n' "$CADDY_IMPORT_LINE" >>"$caddyfile"
}

reload_caddy() {
  caddy validate --config "$CADDY_FILE" --adapter caddyfile || die "caddy validate failed for $CADDY_FILE; see the messages above."
  if systemctl is-active --quiet caddy; then
    systemctl reload caddy
  else
    systemctl enable --now caddy
  fi
}

set_up_caddy() {
  if "$WITH_CADDY"; then
    step "Installing Caddy from its package repository"
    case "$PKG_MANAGER" in
      apt) add_caddy_apt_repository ;;
      dnf) add_caddy_dnf_repository ;;
    esac
  elif [[ ! -f "$(target "$CADDY_SITE")" ]]; then
    return 0
  elif ! caddy_can_serve "$PUBLIC_ORIGIN"; then
    warn "$CADDY_SITE is left as it is: PUBLIC_ORIGIN \"$PUBLIC_ORIGIN\" is not a domain on port 443."
    CADDY_IN_USE=true
    return 0
  fi
  step "Writing the Caddy site $CADDY_SITE for $PUBLIC_ORIGIN"
  write_caddy_site
  add_caddy_import
  reload_caddy
  CADDY_IN_USE=true
}

# ---------------------------------------------------------------------------------------------------
# Git mode's first check

# A string of a JSON record a git-mode unit wrote, such as head.json's version, read as text so the
# host needs no jq: empty when it is null, missing or not a string. The build user writes the
# folder, so a symlink or anything but a file is never read, nor more than 16 KiB.
json_value() {
  local file="$1" key="$2" value
  [[ -f "$file" && ! -L "$file" ]] || return 0
  value=$(head -c 16384 -- "$file" | grep -oE "\"$key\"[[:space:]]*:[[:space:]]*\"([^\"\\\\]|\\\\.)*\"" | head -n 1) ||
    return 0
  value=$(trim "${value#*:}")
  value=${value:1:-1}
  value=${value//\\\"/\"}
  value=${value//\\n/$'\n'}
  printf '%s' "${value//\\\\/\\}"
}

GIT_CHECK_RESULT=""

# The first check, once the service runs, so the install says whether this server reaches the
# branch. A failure fails nothing: a private repository's deploy key comes after the install.
run_first_git_check() {
  "$GIT_MODE" && "$FIRST_INSTALL" || return 0
  local head version failure
  step "Checking $GIT_BRANCH of $GIT_REPOSITORY ($GIT_CHECK_UNIT)"
  systemctl start "$GIT_CHECK_UNIT" || warn "$GIT_CHECK_UNIT failed; see sudo journalctl -u $GIT_CHECK_UNIT."
  head=$(target "$BUILD_DIR/head.json")
  version=$(json_value "$head" version)
  failure=$(json_value "$head" failure)
  if [[ -n "$version" && -z "$failure" ]]; then
    GIT_CHECK_RESULT="The branch's head is $(json_value "$head" commit), which builds as $version."
  else
    GIT_CHECK_RESULT="The check found no commit: ${failure:-see sudo journalctl -u $GIT_CHECK_UNIT}"
    warn "$GIT_CHECK_RESULT"
  fi
}

# The user and host `ssh -T` greets for an ssh repository, such as git@github.com; empty for https.
ssh_destination() {
  local rest
  case "$1" in
    git@*) printf '%s' "${1%%:*}" ;;
    ssh://*)
      rest=${1#ssh://}
      rest=${rest%%/*}
      [[ "$rest" == *@* ]] || rest="git@$rest"
      printf '%s' "${rest%%:*}"
      ;;
  esac
}

print_git_mode() {
  "$GIT_MODE" && "$FIRST_INSTALL" || return 0
  local destination
  destination=$(ssh_destination "$GIT_REPOSITORY")
  printf '\nGit mode: updates build the selected branch of %s on this server, starting with %s;\n' "$GIT_REPOSITORY" "$GIT_BRANCH"
  printf 'switch branches in Settings > Updates (docs/installation/git-mode.md).\n'
  git_guarantee
  printf '%s\n' "$GIT_CHECK_RESULT"
  if [[ -n "$destination" ]]; then
    cat <<EOF

For a private repository, give the build user a key of its own:
  sudo -u $BUILD_USER mkdir -p -m 0700 $BUILD_DIR/.ssh
  sudo -u $BUILD_USER ssh-keygen -t ed25519 -N '' -f $BUILD_DIR/.ssh/id_ed25519
Add $BUILD_DIR/.ssh/id_ed25519.pub to the repository as a read-only deploy key, never one
that can push. Then accept the server's host key once (check its fingerprint, answer yes), or put
it in $BUILD_DIR/.ssh/known_hosts with ssh-keyscan, and check again:
  sudo -u $BUILD_USER ssh -T $destination
  sudo systemctl start $GIT_CHECK_UNIT
EOF
  else
    printf 'A private repository needs its ssh address (ssh://... or git@host:owner/repo) and a\n'
    printf 'read-only deploy key: see docs/installation/git-mode.md, then change it in %s.\n' "$CONFIG_FILE"
  fi
  printf '\nBuild and install the head of the branch with: sudo nothomealone update\n'
}

# ---------------------------------------------------------------------------------------------------
# Finish

print_proxy_examples() {
  local port example
  port=$(listen_port)
  printf '\nThe app listens on 127.0.0.1:%s. Put a TLS reverse proxy in front of it, such as one of\n' "$port"
  printf 'these examples (also in %s/current/deploy/proxy/), or run this again with --with-caddy:\n' "$OPT_DIR"
  for example in Caddyfile.example nginx.conf.example; do
    printf '\n--- %s/current/deploy/proxy/%s\n' "$OPT_DIR" "$example"
    cat -- "$RELEASE/deploy/proxy/$example"
  done
}

print_finish() {
  printf '\nNotHomeAlone %s is installed and running.\n' "$VERSION"
  if "$UPGRADE" && [[ "$OLD_VERSION" != "$VERSION" ]]; then
    printf 'Updated from %s, which is kept in %s/%s for a rollback.\n' "$OLD_VERSION" "$OPT_DIR" "$OLD_VERSION"
  fi
  if "$FIRST_INSTALL"; then
    printf '\nOpen this link to create the first admin (valid for 1 hour, once):\n'
    bash "$(target "$CLI_PATH")" setup-link ||
      warn "no set-up link now; print one later with: sudo nothomealone setup-link"
  fi
  "$CADDY_IN_USE" || print_proxy_examples
  print_git_mode
  cat <<EOF

Backups: a backup archive holds everything, the secret key included, so keep archives as private as
this server. Choose the folder off this server they go to with:
  sudo nothomealone backup-target <folder>
EOF
}

# ---------------------------------------------------------------------------------------------------
# Install and upgrade

install_main() {
  check_system_and_release
  check_no_update_running
  detect_install
  choose_update_source
  check_build_resources
  choose_settings
  check_caddy_origin
  confirm_downgrade

  install_polkit
  install_git
  stage_release
  if "$UPGRADE"; then
    check_migrations
    stop_service
    take_pre_update_snapshot
  fi
  install_service_user
  install_release
  if "$UPGRADE" && [[ "$OLD_VERSION" != "$VERSION" ]]; then set_rollback_hint; fi
  install_system_files
  reload_systemd
  systemctl enable "$SERVICE_UNIT"
  run_checks
  start_service
  # The new release runs: a failure from here on, such as Caddy's, is no reason to roll back.
  ROLLBACK_HINT=""
  set_up_caddy
  run_first_git_check
  print_finish
}

# --apply-update, the update helper's path (install-script.md, Upgrade): the helper has stopped the
# service and taken the snapshot, and it starts and checks the service after. So this puts the
# release and the system files in place and reloads systemd, and never asks, stops, starts, backs up,
# prints a set-up link or touches Caddy. Everything that path does differently is here.
apply_update_main() {
  check_system_and_release
  detect_install
  "$UPGRADE" && ! "$FIRST_INSTALL" && [[ -e "$(target "$SECRET_KEY_FILE")" ]] ||
    die "--apply-update only updates an install that has $OPT_DIR/current, $CONFIG_FILE and $SECRET_KEY_FILE."
  choose_update_source
  install_polkit
  install_git
  stage_release
  install_service_user
  install_release
  install_system_files
  reload_systemd
  run_checks
  printf '\nNotHomeAlone %s is in place; the update helper starts it.\n' "$VERSION"
}

# ---------------------------------------------------------------------------------------------------
# Uninstall

confirm_purge() {
  printf '%s\n' "--purge also deletes $CONFIG_DIR (the settings and the secret key) and $DATA_DIR," \
    "with the database, the uploaded files and the snapshots on this server. Archives in the backup" \
    "target stay where they are." >&2
  ask "Type \"$PURGE_PHRASE\" to go on: " || die "no terminal to confirm --purge on; nothing was removed."
  [[ "$ANSWER" == "$PURGE_PHRASE" ]] || die "not confirmed; nothing was removed."
}

remove_paths() {
  local pattern path
  for pattern in "$@"; do
    # The pattern is left unquoted to expand its glob; ROOT is quoted.
    # shellcheck disable=SC2206
    local -a matches=("$ROOT"$pattern)
    for path in "${matches[@]}"; do
      if [[ -e "$path" || -L "$path" ]]; then
        step "Removing ${path#"$ROOT"}"
        rm -rf -- "$path"
      fi
    done
  done
}

uninstall_main() {
  check_root
  "$PURGE" && confirm_purge
  local caddy_site_existed=false
  [[ -e "$(target "$CADDY_SITE")" ]] && caddy_site_existed=true

  step "Stopping NotHomeAlone"
  systemctl stop "$SERVICE_UNIT" 'nothomealone-update*.service' 2>/dev/null || true
  systemctl disable "$SERVICE_UNIT" 2>/dev/null || true
  remove_paths "${UNINSTALL_PATHS[@]}"
  if "$caddy_site_existed" && systemctl is-active --quiet caddy; then
    systemctl reload caddy || warn "could not reload Caddy; run sudo systemctl reload caddy."
  fi
  if "$PURGE"; then
    remove_paths "${PURGE_PATHS[@]}"
    step "Removing the service user $SERVICE_USER and the build user $BUILD_USER"
    userdel "$SERVICE_USER" 2>/dev/null || true
    groupdel "$SERVICE_USER" 2>/dev/null || true
    userdel "$BUILD_USER" 2>/dev/null || true
    groupdel "$BUILD_USER" 2>/dev/null || true
  fi
  systemctl daemon-reload

  if "$PURGE"; then
    printf '\nNotHomeAlone is removed, with its settings, key and data.\n'
  else
    printf '\nNotHomeAlone is removed. Kept: %s (settings and secret key), %s (data and snapshots)\n' "$CONFIG_DIR" "$DATA_DIR"
    printf 'and the service user; --uninstall --purge removes those too.\n'
  fi
  if "$caddy_site_existed"; then printf 'Caddy stays installed; only %s was removed.\n' "$CADDY_SITE"; fi
}

# ---------------------------------------------------------------------------------------------------

main() {
  parse_options "$@"
  if "$UNINSTALL"; then
    uninstall_main
  elif "$APPLY_UPDATE"; then
    apply_update_main
  else
    install_main
  fi
}

main "$@"
