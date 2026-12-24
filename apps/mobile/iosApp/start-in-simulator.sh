#!/bin/bash
# Installs a Simulator build of the app on a fresh iPhone Simulator, starts it, takes screenshots in light and dark,
# and fails when the app didn't stay open. Needs a Mac with Xcode.
#
#   apps/mobile/iosApp/start-in-simulator.sh <NotHomeAlone.app> <output folder>
set -euo pipefail

app=$1
output=$2
model=${SIMULATOR_MODEL:-iPhone 17}
# How long the first screen gets to draw on a slow runner.
seconds_to_draw=20

mkdir -p "$output"
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
device=$(xcrun simctl create "NotHomeAlone" "$model")
trap 'xcrun simctl delete "$device"' EXIT

xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
# Prints "<bundle ID>: <process ID>"; a Simulator's app is a process of the Mac.
process=$(xcrun simctl launch "$device" "$bundle_id" | awk '{print $NF}')

for appearance in light dark; do
  xcrun simctl ui "$device" appearance "$appearance"
  sleep "$seconds_to_draw"
  xcrun simctl io "$device" screenshot "$output/start-$appearance.png"
done

if ! kill -0 "$process"; then
  xcrun simctl spawn "$device" log show --last 5m --predicate 'process == "NotHomeAlone"' > "$output/app.log" || true
  cp ~/Library/Logs/DiagnosticReports/NotHomeAlone* "$output/" || true
  echo "The app closed after starting; its log is in $output" >&2
  exit 1
fi
echo "The app started and stayed open."
