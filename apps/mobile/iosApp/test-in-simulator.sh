#!/bin/bash
# Runs the app's UI tests on an iPhone Simulator, against a NotHomeAlone server started for them
# (apps/mobile/scripts/ios-family-server.ts). Needs a Mac with Xcode, Node, `pnpm build` and `pnpm map-assets`, and the
# app and its tests built with `xcodebuild build-for-testing`. Uses the booted Simulator SIMULATOR_ID names, or else makes
# a fresh one of its own. ONLY_TEST runs one class or test of the UI tests, such as UsingEveryModuleTests.
#
#   apps/mobile/iosApp/test-in-simulator.sh <derived data folder> <output folder>
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
derived_data=$1
output=$2
photos="$here/../../server/test-fixtures/media"
control=http://127.0.0.1:8473
# Longer than ios-family-server.ts gives the server alone, as it then fills in the family.
seconds_to_start=300

mkdir -p "$output"
# An earlier run's results: xcodebuild refuses to write over them.
rm -rf "$output/ui-tests.xcresult" "$output/ui-tests"
family=$(mktemp -d)
own_device=
server=
clean_up() {
  if [ -n "$server" ]; then kill "$server" || true; fi
  if [ -n "$own_device" ]; then xcrun simctl delete "$own_device" || true; fi
  rm -rf "$family"
}
trap clean_up EXIT

"$here/make-certificates.sh" "$family"
node "$here/../scripts/ios-family-server.ts" "$family" > "$output/server.log" 2>&1 &
server=$!

if [ -z "${SIMULATOR_ID:-}" ]; then
  own_device=$("$here/make-simulator.sh")
fi
device=${SIMULATOR_ID:-$own_device}
xcrun simctl keychain "$device" add-root-cert "$family/authority.crt"
# A photo turned by its EXIF and a HEIC, both taken in December 2026, by which the tests know them.
xcrun simctl addmedia "$device" "$photos/photo-orientation6-gps-icc.jpg" "$photos/photo-gps-icc.heic"
# An enrolled face, for the app lock; Simulator's menu Features › Face ID sends the same.
face_enrolled=com.apple.BiometricKit.enrollmentChanged
xcrun simctl spawn "$device" notifyutil -s "$face_enrolled" 1
xcrun simctl spawn "$device" notifyutil -p "$face_enrolled"

waited=0
until curl --fail --silent --output /dev/null "$control/family"; do
  if ! kill -0 "$server" 2> /dev/null || [ "$waited" -ge "$seconds_to_start" ]; then
    cat "$output/server.log" >&2
    echo "The family's server didn't start" >&2
    exit 1
  fi
  sleep 1
  waited=$((waited + 1))
done

started_at=$(date '+%Y-%m-%d %H:%M:%S')
only=NotHomeAloneUITests${ONLY_TEST:+/$ONLY_TEST}
status=0
xcodebuild test-without-building \
  -project "$here/NotHomeAlone.xcodeproj" \
  -scheme NotHomeAlone \
  -configuration Debug \
  -destination "id=$device" \
  -only-testing:"$only" \
  -derivedDataPath "$derived_data" \
  -resultBundlePath "$output/ui-tests.xcresult" > "$output/ui-tests.log" 2>&1 || status=$?

# Which sockets and map tiles the app asked for, and whether the token came in their header.
curl --silent --output "$output/sockets.json" "$control/sockets" || true
curl --silent --output "$output/map-tiles.json" "$control/map-tiles" || true
xcrun xcresulttool export attachments --path "$output/ui-tests.xcresult" --output-path "$output/ui-tests" || true
if [ "$status" -ne 0 ]; then
  cat "$output/ui-tests.log" >&2
  xcrun simctl spawn "$device" log show --start "$started_at" --predicate 'process == "NotHomeAlone"' > "$output/ui-tests-app.log" || true
  cp ~/Library/Logs/DiagnosticReports/NotHomeAlone* "$output/" || true
  exit "$status"
fi

# The tests end signed out, which clears every file the app kept.
app="$derived_data/Build/Products/Debug-iphonesimulator/NotHomeAlone.app"
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
caches="$(xcrun simctl get_app_container "$device" "$bundle_id" data)/Library/Caches"
kept=$(find "$caches" -type f \( -path '*/picked/*' -o -path '*/chat-*/*' -o -path '*/opened-files/*' \))
if [ -n "$kept" ]; then
  echo "Signing out left these files on the phone:" >&2
  echo "$kept" >&2
  exit 1
fi
echo "The UI tests passed."
