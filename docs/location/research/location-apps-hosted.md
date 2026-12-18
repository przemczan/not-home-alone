# Hosted family location apps: notes

What Life360, Google Family Link, Google Find Hub, Apple Find My, FamilyWall,
familyhub.pl and Glympse offer for sharing where family members are, each fact
with its source. As seen on 2026-12-18; compared in
[other-apps-features.md](other-apps-features.md).

## How this was gathered

- Sources are the vendors' own help centres, product and pricing pages, and
  store listings. Apple's and Google's help pages, FamilyWall's help centre
  and familyhub.pl's app code were read directly.
- Life360's and Glympse's help centres refuse scripted reads, so their facts
  come from search results quoting those pages, and the plan limits and
  prices should be checked on the live pages before relying on them.
- "Not found" means the sources read don't say; it is not proof the app lacks
  the feature.

## Life360

- **Map:** members of a Circle see each other once they join; sharing can be
  turned off per Circle; Temporary Circles expire ([share][l-share],
  [temporary][l-temp]). Updates come from an algorithm that wakes the phone
  when needed rather than on a fixed interval; detecting drives needs the
  "Always" permission ([battery use][l-battery], [privacy][l-privacy]).
- **Check In:** sends a place to the Circle while sharing is off; paid
  members in some countries also reach an emergency dispatch centre
  ([check in][l-checkin]).
- **Places:** arrive and leave alerts per member; 2 Places free, 5 in Silver,
  up to 250 in Gold and Platinum ([places][l-places], [plans][l-plans]).
- **History:** 2 days free, 7 in Silver, 30 in Gold and Platinum; it belongs to
  the account, and turning sharing off doesn't delete it ([share][l-share],
  [history][l-history]).
- **Battery:** shown to the Circle and can't be hidden while sharing; a
  low-battery alert below 10% ([battery][l-batt]).
- **Safety and driving:** SOS shares the location with every Circle
  ([share][l-share]); Crash Detection alerts the Circle, with emergency
  dispatch in paid plans ([crash][l-crash]); driver reports with top speed,
  a family summary free and per-driver reports paid ([plans][l-plans]).
- **Pause and hide:** turning sharing off shows "Location Sharing Paused" to
  others; a Bubble shows only a rough area, and any member can burst it,
  which shows the exact location and tells the Circle ([bubbles][l-bubbles]).
- **Notifications:** place arrive and leave, low battery, crash, SOS, and
  "No Show" when someone doesn't arrive in time ([no show][l-noshow],
  [smart notifications][l-smart]).
- **Price:** free, Silver, Gold and Platinum, prices by country
  ([plans][l-plans]); Android and iOS.

## Google Family Link

- **Map:** a parent turns on "See your child's location" for the child's
  Android phone or Fitbit; only the most used device shows; the child doesn't
  see the parent here, but may share back with parents through Google Maps
  ([location][g-fl]). Children under 13 share real-time location only with
  their parents ([sharing][g-fl-share]).
- **Places:** a parent adds family places (with "Add home" and "Add school"
  shortcuts) and turns "Arrives" and "Leaves" alerts on per place; alerts need
  high-accuracy location on the child's phone ([location][g-fl]).
- **History:** Location History is turned off for children under 13
  ([history][g-fl-hist]); no history view found.
- **Precision:** a parent can turn on high accuracy on the child's phone
  ([location][g-fl]); no coarse option found.
- **Stopping:** a child whose supervision was added to an existing account may
  stop it, which stops location; parents and child are told when supervision
  stops ([stop supervision][g-fl-stop], [at 13][g-fl-13]).
- Battery, SOS, crash and driving: not found. Free.

## Google Find Hub

Person sharing runs on Google Location Sharing, shared with Maps and Family
Link ([Find Hub sharing][g-fh]).

- **Map:** each person picks whom to share with; it is per person, not a
  group, and need not be mutual. A list filters "Sharing with you" and
  "You're sharing with" ([Find Hub sharing][g-fh]).
- **Updates:** refreshed while the app is open; "Refresh" and
  "Request location" ask for a fresh one, the latter with a notification and
  an email to the other person ([Find Hub sharing][g-fh]).
- **Timed share:** one hour, until the end of the day, until stopped or a
  custom time; or a link, which anyone holding it can open ([Find Hub
  sharing][g-fh]).
- **Places:** arrive and leave notifications for people who share with you
  ([Find Hub sharing][g-fh]).
- **Battery:** a share shows the battery percentage, and Maps adds whether
  it is charging ([Find Hub sharing][g-fh], [Maps sharing][g-maps]).
- **Pause and hide:** stop a share, turn off sharing for the whole device, or
  hide someone from your own map without stopping theirs ([Find Hub
  sharing][g-fh]).
- History, SOS, crash and precision: not found. Free; Android, and Maps
  sharing on iPhone too.

## Apple Find My with Family Sharing

- **Map:** the organizer turns on sharing for the family; each member then
  chooses whether, and with which members, to share; "Automatically Share
  Location" includes members who join later ([family sharing][a-fs]).
- **Timed share:** one hour, until the end of the day, indefinitely or a
  custom time, in Find My or Messages ([sharing][a-share]).
- **Check In:** tells a chosen contact you arrived; if you don't, it shares
  your location, signal and battery ([sharing][a-share]).
- **Places:** arrive, leave and "not at a place at a time" notifications;
  a recurring one set by someone else needs your consent, and you are told
  ([sharing][a-share], [family sharing][a-fs]).
- **Safety:** after an Emergency SOS call the iPhone texts emergency contacts
  your location and its updates for a while ([SOS][a-sos]); Crash Detection
  does the same after a severe crash ([crash][a-crash]).
- **Precision:** no coarse option found; Precision Finding guides two
  iPhone 15 or later owners to each other ([sharing][a-share]).
- **Stopping:** stop sharing with any member at any time, or "Hide Location"
  for the rest of the day ([sharing][a-share], [iPhone guide][a-guide]).
- History and battery for ongoing sharing: not found. Free; Apple devices
  only.

## FamilyWall

- **Map and sharing:** each member chooses per member: "Never", "Always",
  "Temporary" (an hour by default) or "Places only" ([share][fw-share]).
- **Places:** "Family Places" with "Place alerts"; "Family locator" and place
  alerts are Premium only ([premium][fw-premium], [included][fw-included]).
- **Updates:** "recent and real-time whereabouts"; needs "Always" location on
  iOS and high accuracy on Android ([included][fw-included],
  [improve location][fw-improve]).
- History, battery, SOS, crash and precision: not found. Premium is $7.99 a
  month or $44.99 a year for the family ([premium][fw-premium]); Android and iOS
  ([Play listing][fw-play]).

## familyhub.pl

The Location module is switched off on the site; these are the English texts
in its app code ([app code][fh-code], fetched 2026-12-18), so they show what
was built or planned, not what works.

- **Map:** "Last known locations of family members with tracking enabled";
  "Family admins and parents can see your location when enabled".
- **Updates:** "High Accuracy (5 min)", "Balanced (15 min)",
  "Battery Saver (30 min)" or "Manual Only"; "Location is NOT automatically
  tracked in the background."
- **Manual:** a "Share my location" button, and "Request location update",
  which notifies the member.
- **Precision:** "Exact Location", "Neighborhood (~500m)" (the default,
  randomised), "City (~5km)" and "Hidden".
- **Places and history:** safe zones with entry and exit alerts are marked
  "Coming soon"; history kept "Session only", 24 hours, 7 or 30 days, cleaned
  daily, with export and "Delete All Location Data".
- **Pause:** for 1 hour, 4 hours, "Until tomorrow" or "Until I resume".
- **Emergency:** "Emergency Location Request" asks for the exact location
  "regardless of their privacy settings"; the member must approve it, and
  every request is logged.
- Battery display, check-ins, crash and driving: not in the app code. Part of
  the Ultimate plan.

## Glympse

- **Timed share:** a "Glympse" sends a link for 5 minutes to 12 hours, opened
  in a browser without an account, with an optional destination and arrival
  time; stop or extend it any time ([how to share][gl-share],
  [12-hour limit][gl-limit]).
- **Groups:** invite-only Private Groups, viewed in the app; public Tags
  anyone can join ([private groups][gl-groups], [features][gl-features]).
- **History:** sharing ends when the timer runs out
  ([privacy][gl-privacy]).
- Places, battery, SOS and precision: not found. Free app, paid Tags and a
  business product; Android and iOS.

## Sources

[l-share]: https://support.life360.com/hc/en-us/articles/23053695148823-Share-My-Location
[l-temp]: https://support.life360.com/hc/en-us/articles/42293939193495-Temporary-Circles
[l-battery]: https://support.life360.com/hc/en-us/articles/23053716563223-Life360-and-Battery-Usage
[l-privacy]: https://support.life360.com/hc/en-us/articles/23053679126551-Life360-Location-Sharing-Privacy
[l-checkin]: https://support.life360.com/hc/en-us/articles/23053645947031-Check-In-With-My-Circle
[l-places]: https://support.life360.com/hc/en-us/articles/35609060078743-Places-in-the-Life360-app
[l-plans]: https://www.life360.com/plans-pricing
[l-history]: https://support.life360.com/hc/en-us/articles/23053602225559-Location-Drive-History
[l-batt]: https://support.life360.com/hc/en-us/articles/23053680910487-Troubleshooting-Battery-Levels
[l-crash]: https://support.life360.com/hc/en-us/articles/23053410919063-Life360-Free-Crash-Detection
[l-bubbles]: https://support.life360.com/hc/en-us/articles/23053376685463-Life360-Bubbles-Feature
[l-noshow]: https://support.life360.com/hc/en-us/articles/34106208950935-No-Show-Alerts
[l-smart]: https://support.life360.com/hc/en-us/articles/23053397802263-Smart-Notifications
[g-fl]: https://support.google.com/families/answer/7103413
[g-fl-share]: https://support.google.com/families/answer/7307202
[g-fl-hist]: https://support.google.com/families/answer/9468477
[g-fl-stop]: https://support.google.com/families/answer/9055704
[g-fl-13]: https://support.google.com/families/answer/7106787
[g-fh]: https://support.google.com/android/answer/15992026
[g-maps]: https://support.google.com/maps/answer/15437054
[a-fs]: https://support.apple.com/en-us/105107
[a-share]: https://support.apple.com/en-us/105104
[a-sos]: https://support.apple.com/en-us/104992
[a-crash]: https://support.apple.com/en-us/104959
[a-guide]: https://support.apple.com/guide/iphone/share-locations-family-locate-lost-devices-iph6231f621a/ios
[fw-share]: https://support.familywall.com/en/support/solutions/articles/47001239510-share-your-location-with-one-or-several-members
[fw-premium]: https://www.familywall.com/premium.html
[fw-included]: https://support.familywall.com/en/support/solutions/articles/47001239196-what-is-included-in-familywall-premium-
[fw-improve]: https://support.familywall.com/en/support/solutions/articles/47001239211-improve-location-service
[fw-play]: https://play.google.com/store/apps/details?id=com.familywall
[fh-code]: https://familyhub.pl/assets/index-D69U0zaZ.js
[gl-share]: https://app.glympse.com/faq/how-to-share-your-location-using-the-glympse-app/
[gl-limit]: https://app.glympse.com/faq/why-is-there-a-12-hour-limit-to-share-a-glympse-in-the-glympse-app/
[gl-groups]: https://app.glympse.com/faq/how-do-i-share-my-location-within-a-glympse-private-group/
[gl-features]: https://app.glympse.com/features/
[gl-privacy]: https://app.glympse.com/blog/why-glympse-stands-out-privacy-customization-and-control/
