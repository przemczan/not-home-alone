# Sharing and consent for older children: research

Who shares their location with whom in family-location apps, and how those
apps treat a child who is old enough not to want to be watched. Then the legal
frame in the EU and Poland at a summary level, what NotHomeAlone's earlier
decisions already fix, and four options for the
[Grilling](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6) to choose from. As seen
on 2026-12-18.

The legal part is a summary for product decisions. **It is not legal advice.**

## How this was gathered

- Sources are the vendors' help centres and newsrooms, the GDPR on EUR-Lex,
  Polish statutes, the Polish data protection authority (UODO) and the UN
  Committee on the Rights of the Child. Feature notes on the same apps, with
  more sources, are in [location-apps-hosted.md](location-apps-hosted.md).
- Life360's help centre and some Google and Apple pages refuse scripted
  reads. Those facts come from search results quoting the pages and are
  marked *(via search)*. Check them on the live page before relying on one.
- Where only community forums or the press say something, the text says so.
- "Not found" means the sources read don't say. It doesn't prove the app
  lacks the feature.

## Summary

- **Two models exist.** In the first, a parent watches a child, one way. Google
  Family Link and Apple Screen Time work like this. In the second, members
  choose whom they share with, both ways. Find My, Find Hub, FamilyWall and
  Life360 Circles work like this. Apps for families mix the two: the first
  model for young children, the second for teens and adults.
- **The age where control moves to the child is 13 to 16, set by the
  country.** In Poland, Google uses 16. Google's plan to let a teen stop
  supervision alone met a public backlash. Since January 2026, Google needs a
  parent's approval before a teen under 18 can stop Family Link supervision.
- **No app hides from the child that they are shared.** Every app either shows
  the child whom they share with or relies on the child having agreed. Life360
  shows the whole Circle when someone pauses, and shows when a member bursts
  someone's Bubble.
- **An app can't truly force sharing.** The phone's owner can always revoke
  the location permission or switch the phone off. Only device-owner tools
  such as Family Link or Screen Time can block that. A family app can only
  make stopping visible, so "the Child can't stop" in practice means "the
  Parents see that the Child stopped".
- **Between adults, sharing is always each person's own choice.** No app found
  lets one adult turn on another adult's sharing.
- **Legally,** a family running its own server for itself most likely falls
  under the GDPR's household exemption, so GDPR Art. 8 and the Polish age of
  16 don't bind the family directly. They still make good product defaults.
  Polish family law and the UN child-rights guidance both ask parents to weigh
  an older child's wishes and to keep monitoring proportionate.

## How other apps do it

### Google Family Link

- **Who shares with whom:** a parent turns on "See your child's location" for
  the child's Android phone or Fitbit. The child doesn't see the parent there,
  but may share back through Google Maps ([location][g-fl]). Children under 13
  share real-time location only with their parents ([sharing][g-fl-share]).
- **Who turns it on and off:** the parent, in Family Link. Location accuracy
  must be on on the child's device ([location][g-fl]). Family Link can stop a
  supervised child from changing location settings
  ([Bark's guide][bark-fl]; not confirmed on a Google page).
- **What the child sees:** no on-phone notice when a parent looks was found.
  The child knows they are supervised: the phone says so, and supervision of
  an existing account needs the child's own sign-in to start
  ([existing account][g-fl-stop]).
- **Age threshold:** an account must be supervised under 13 or the country's
  age. That age is **16 in Poland** ([age requirements][g-age]).
- **Stopping supervision:**
  - From the country's age onward, supervision can be stopped. Under 18, the
    child needs a parent's approval, and both are told
    ([existing account][g-fl-stop], [at 13][g-fl-13]).
  - Before that, a teen could turn supervision off alone, with the parent
    told. Google planned to email children approaching 13 about this.
  - After a public backlash, Google made parent approval mandatory from
    January 2026 ([existing account][g-fl-stop],
    [Bitdefender][bd-google], [Al Jazeera][aj-google]).
  - When supervision stops, location stops too ([location][g-fl]).
- **Between adults:** Google Location Sharing (Maps, Find Hub) is per person.
  Each person picks whom to share with, the sharing need not be mutual, and a
  list shows "Sharing with you" and "You're sharing with" ([Find Hub][g-fh]).
  "Request location" sends the other person a notification and an email
  ([Find Hub][g-fh]).

### Apple Family Sharing, Find My and Screen Time

- **Who shares with whom:** the family organizer turns location sharing on for
  the family. Each member then chooses whether to share, and with which
  members ([family sharing][a-fs]). Sharing is per person, not all-or-nothing.
- **Child accounts:** the age for a child account depends on the country or
  region; under 13 is the usual default ([region rules][a-region]).
  - A child under 13 can't leave the family group. The organizer can only move
    them to another group or delete the account ([remove a child][a-remove]).
  - A teen of 13 to 17 can't leave while Screen Time parental controls are on
    ([leave][a-leave]).
- **Who turns it off:** any member can stop sharing with anyone at any time
  ([sharing][a-share]). A parent can block this for a child with Screen Time,
  under Content & Privacy Restrictions › Location Services ›
  "Don't Allow Changes" ([parental controls][a-pc]). The exact path is
  described in Apple's community forums ([forum][a-forum]) rather than on the
  help page.
- **Pause:** "Hide Location" for the rest of the day, or stop sharing
  ([iPhone guide][a-guide]).
- **What others are told:** no guaranteed notice when someone stops. Apple
  says people "may notice" ([personal safety][a-ps]).
- **Places:** a recurring place notification set up by someone else needs your
  consent, and you are told when one is set ([sharing][a-share]). This is
  Apple's clearest "the watched person knows" rule.
- **2025:** Apple added defaults for teens (13–17) and an age-range API, where
  a child with managed Screen Time can't change how their age range is shared
  ([Apple newsroom][a-2025]). Nothing new about Find My was found.

### Life360

- **Who shares with whom:** a Circle shares both ways. Everyone in it sees
  everyone once they join, and a person can be in several Circles
  ([share][l-share]). Circle admins can remove members, the member is told,
  and an admin can't force a member's sharing on *(via search;
  [members control][l-control])*.
- **Pause:** turning sharing off is per Circle. The others then see "Location
  Sharing Paused" under the member's name. Pausing doesn't delete history
  already kept ([share][l-share], [history][l-history]).
- **Bubbles, Life360's teen model:** built with teens in 2020
  ([TechCrunch][tc-bubbles], [press][l-press]).
  - A Bubble shows a rough area instead of the exact spot. At launch it was
    1 to 25 miles across, for 1 to 6 hours.
  - Safety features stay on during a Bubble. It bursts by itself on a detected
    crash or emergency.
  - Any Circle member can burst someone's Bubble when worried. That shows the
    exact location and tells the whole Circle. The creator can end it early.
  - An admin can turn Bubbles on or off for the Circle's members
    ([bubbles][l-bubbles], *via search*).
- **Age threshold:** under 13 needs a parent's verified consent, or a higher
  age where local law asks ([age of independence][l-age]; terms *via search*).
- **History of trust:** in 2021, Life360 was reported to sell precise location
  data of teens and adults to data brokers ([The Markup][markup]). For a
  self-hosted app this is the strongest argument: families do care where
  location data goes.

### FamilyWall

- **Who shares with whom:** each member chooses per other member: "Never",
  "Always", "Temporary" (an hour by default) or "Places only"
  ([share][fw-share]). "Places only" means the others are told only on
  arriving at or leaving a family place, never shown the live spot.
- Whether a parent can set a child's choice, or child accounts by age: not
  found.

### Snapchat Family Center

- Location sharing is off by default, and only with accepted friends. Since
  November 2024, a parent can *ask* a teen to share their live location.
  Parents also see which friends the teen shares with
  ([Snap newsroom][snap]).
- The teen agrees; the parent can't switch it on. Of all the apps, this one
  most clearly treats the teen as the person who decides.

### Others

- **Microsoft Family Safety** removed location sharing at the end of
  November 2024 ([Microsoft][ms-fs], [forum][ms-forum]).
- **familyhub.pl** sets a "Neighborhood (~500 m)" precision by default and has
  "Pause until I resume". Its "Emergency Location Request" asks for the exact
  location "regardless of their privacy settings", but the member must still
  approve it, and every request is logged
  ([hosted notes](location-apps-hosted.md#familyhubpl)).

### Compared

| | Who shares with whom | Child can stop or pause | Others told | Child sees who sees them | Age where control moves |
|---|---|---|---|---|---|
| Family Link | Parent sees child, one way | No, unless supervision stops | Both told when supervision stops | Knows they are supervised | 13, or the country's age (16 in Poland); parent approval under 18 since 2026 |
| Apple | Each member, per member | Yes, unless Screen Time locks it | No guaranteed notice | Yes, in Find My | Under 13 a child account; 13–17 with Screen Time |
| Life360 | Circle, both ways | Yes: pause, or a Bubble | "Paused" shown; burst told to all | Yes, the Circle | 13 with a parent's consent below it |
| FamilyWall | Each member, per member | Yes | Not found | Yes | Not found |
| Snapchat | Friends, both ways; parent asks | Yes | Not found | Yes | 13 (Snapchat's minimum age) |
| familyhub.pl (app code, not live) | Admins and Parents see members | Yes: pause, precision | Emergency request logged | "Parents can see your location" | Not found |

## The legal angle (summary, not legal advice)

### GDPR Art. 8 and the Polish age of 16

- **Art. 8** applies to *information society services offered directly to a
  child* where *consent* is the legal basis. Below 16, the consent must be
  given or authorised by a parent. Member States may lower the age, but not
  below 13 ([GDPR][gdpr]).
- **Recital 38** says children's data merits specific protection, naming
  marketing and building personality or user profiles. It doesn't name
  location data. It also says that preventive or counselling services offered
  directly to a child shouldn't need parental consent ([GDPR][gdpr]).
- **Poland kept 16.** The draft of the 2018 Polish data protection act
  proposed 13, but the act didn't lower the age, so the GDPR's default of 16
  applies ([pit.pl][pl-16]; Google also uses 16 for Poland,
  [age requirements][g-age]).
- **Polish family law:**
  - From 13, a child has limited legal capacity (Civil Code art. 15).
  - Parents decide for a child under parental authority, but should hear the
    child before important matters, as the child's maturity allows, and take
    its reasonable wishes into account (Family and Guardianship Code art. 95
    §4, [KRiO art. 95][krio95]).
- **UODO** wrote about locating children in 2024. It treats a child's location
  as data that needs care, and asks parents to balance safety against the
  child's privacy and growing autonomy ([UODO bulletin][uodo-geo]).
- **The UN Committee on the Rights of the Child** (General Comment 25, 2021,
  paras 75–77) asks for two things. Digital monitoring of children shouldn't
  be routine or happen without the child's knowledge. Parents' monitoring
  should be proportionate and fit the child's evolving capacities
  ([GC 25][gc25]).

### What it means for a self-hosted family app

- **The family, not the project, holds the data.** NotHomeAlone runs on the
  family's own server ([product 0001](../../product/decisions/0001-one-family-per-instance.md)).
  The project never receives the locations and offers no service, so it isn't
  a controller of them and doesn't "offer a service to a child".
- **The household exemption most likely applies.** The GDPR doesn't cover
  processing "by a natural person in the course of a purely personal or
  household activity" (Art. 2(2)(c), Recital 18, [GDPR][gdpr]). Parents
  keeping their family's locations on their own server, for the family only,
  fits that.
  - The Court of Justice reads the exemption narrowly. Publishing data to an
    unlimited audience ([Lindqvist][lindqvist]) or filming a public street
    ([Ryneš][rynes]) falls outside it.
  - So the exemption weakens once data leaves the family, through a public
    link, or once someone runs an instance for other people as a service.
- **So Art. 8's age of 16 doesn't bind the family directly.** It is still the
  age Polish law and Google treat as "old enough to decide about one's data".
  That makes 16 a sensible default for "the Child decides", and 13 a sensible
  "the Child is heard" age.
- **Between adults, consent is required in practice.** Tracking an adult
  without their knowledge can amount to stalking (Polish Penal Code
  art. 190a: persistent harassment that significantly violates privacy,
  [kk art. 190a][kk190a]). Apps built for partners and flatmates don't let
  one adult switch on another's sharing, and NotHomeAlone shouldn't either.
  This matters because a flatmate or grandparent is a Parent
  ([accounts 0009](../../accounts-and-access/decisions/0009-roles.md)).

## What NotHomeAlone already fixes

- **Two roles, no Teen.** Every member is a Parent or a Child. A "teen" is a
  Child with different per-member settings, not a role
  ([accounts 0009](../../accounts-and-access/decisions/0009-roles.md)). So a teen
  model here is a setting on a Child, not a new role.
- **Module permission:** edit, view or none per member, with a role default
  ([modules 0010](../../modules/decisions/0010-permissions-and-role-defaults.md)).
  It says who may *use* the Location module, not whose location they see. Who
  sees whom needs its own rule, which is the question here.
- **Any Parent runs a Child's account,** including permissions and sign-ins.
  Only an admin does that for a Parent
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
  A per-Child sharing setting therefore belongs to "any Parent", and a
  Parent's own sharing to the Parent alone.
- **Nobody reads a Child's private items**
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
  Whether a Child's location is "private" is what the options below decide.
  None of them makes it private from Parents by default for a young Child.
- **The birthday year is optional**
  ([accounts 0020](../../accounts-and-access/decisions/0020-profile-birthday.md)),
  so the app can't always know a Child's age. An age rule can prompt a Parent
  when the year is known, but it can't be the only switch.
- **The audit log never records module actions**
  ([accounts 0015](../../accounts-and-access/decisions/0015-audit-log.md)).
  "Paused" or "stopped sharing" would be shown in the Location module itself,
  not logged there.

## Parts every option shares

Every app studied does these things, and they follow from the legal summary,
so they are assumed in each option below:

- **Visible to the one shared.** A member always sees, on their own phone,
  that they are sharing and with whom. Nothing is shared silently.
- **Adults decide for themselves.** A Parent's location is shared only with
  the members that Parent chooses. No admin or other Parent can turn it on.
- **Stopping is visible, not impossible.** The Android app can't stop anyone
  revoking the location permission or switching the phone off. What the
  options differ in is whether stopping is *allowed*, and who sees that it
  happened.
- **A safety action, such as SOS or a check-in, works even when sharing is
  paused,** as in Life360 and Apple. Whether the first version has one is
  decided in
  [Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c).

## Options

### Option 1: Children share with Parents; only a Parent turns it off

Family Link's model for young children.

- **Who shares with whom:** a Child's location is shared with every Parent
  while the module is on for them. A Child chooses whether to share with
  other Children. Parents choose for themselves.
- **Who turns it off:** any Parent, for a Child. The Child can't pause in the
  app. If the Child revokes the permission, Parents see "Location off" with
  the time.
- **What the Child sees:** a permanent note: "Your Parents see where you are".
- **Roles:** fits accounts 0012 as it stands; nothing new on the Child.
- **For:** simplest to build and to explain; gives Parents the certainty the
  Idea asks for.
- **Against:**
  - Ignores the second half of the need, "an older child may not want to be
    tracked". The only way out is to switch the module off for that Child.
  - The app has no answer once a teen pushes back. The likely result is a
    phone left at home, or a permission revoked in Android settings.

### Option 2: Everyone shares; anyone may pause, and the family sees it

Life360's Circle model, with Bubbles.

- **Who shares with whom:** Children share with every Parent; each Parent
  chooses whom they share with.
- **Pausing:** every member, Child included, may pause for a set time (an
  hour, until tonight) or switch to "approximate" (a rough area). Parents see
  "Paused until 21:00" or a circle instead of a dot.
- **Override:** any Parent may end a Child's pause or approximate area. The
  Child and every Parent are told who ended it.
- **Roles:** the same for every Child; no new setting.
- **For:**
  - Gives a teen room without hiding anything.
  - The override and its notice make it a family conversation, not a secret.
- **Against:**
  - A 7-year-old and a 16-year-old get the same freedom, unless Parents ask
    the young one not to use it.
  - An override any Parent can use whenever they like can make the pause feel
    hollow to a teen.
  - More to build: pause times, approximate areas and the override with its
    notices.

### Option 3: A Parent hands control to each Child when ready

Age-graded, like Family Link's supervision, but decided by the Parents.

- **The setting:** a per-Child setting, "Decides about their own location",
  off by default.
  - Any Parent may turn it on.
  - When the Child's birthday year is known, the app prompts the Parents at
    16, the Polish age of digital consent. It may also prompt at 13 to talk
    about it.
  - Turning it back off needs a Parent, and the Child is told.
- **When the setting is off:** as in Option 1, or Option 2 without the
  override; this is a sub-choice. The Child shares with Parents and sees that
  they do.
- **When the setting is on:** the Child is treated like a Parent for their own
  location. They choose whom to share with, and may pause, approximate or
  stop. Parents see "Not sharing" rather than nothing.
- **Roles:** fits accounts 0009's "per-member settings make a teen" without a
  Teen role. A Parent changes it, as any Child setting
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
- **For:**
  - Matches how families actually grow, and the law's direction (hear the
    child, more say with age).
  - One switch, so it is easy to explain.
- **Against:**
  - One more setting per Child, and the two states to design and test.
  - A Parent can leave it off forever. The app only prompts; it doesn't
    enforce.

### Option 4: Everyone chooses for themselves

Apple Find My, FamilyWall and Snapchat, without Screen Time's lock.

- **Who shares with whom:** every member, Child included, chooses whom they
  share with, per member, and may stop or pause at any time. A Parent may
  *ask* a Child to share (Snapchat), which the Child accepts or declines.
- **What Parents see:** whom each Child shares with, not only themselves
  (Snapchat).
- **Roles:** no difference between Parent and Child for location; the module
  permission alone decides who uses it.
- **For:**
  - Most respectful, and the simplest rule: "your location, your choice".
  - Legally the cleanest, as it rests on each person's own consent.
- **Against:**
  - Gives Parents of a young child no certainty, which is the reason the
    module exists ("I would like to know where my kids are").
  - The family must agree on the rules outside the app.

### Trade-offs at a glance

| | Parents' certainty | Teen's say | Fits roles as they are | Build size |
|---|---|---|---|---|
| 1. Parents decide | High | None | Yes | Small |
| 2. Visible pause and override | Medium–high | Some, overridable | Yes | Medium |
| 3. Parent hands over control | High while young, then the teen's | Grows with age | Yes, plus one Child setting | Medium |
| 4. Each chooses | Low | Full | Yes | Small–medium |

Options 2 and 3 both answer the two halves of the
[Idea](/work/ideas?idea=4652d79c-789a-45c0-8c3b-ae613225b214), the Parents'
need and the older child's, without a Teen role. Option 2 gives every Child
the same say, while Option 3 lets it grow with each Child. Option 2's visible
pause can be Option 3's "setting off" behaviour. The choice is the Grilling's.

## Sources

[g-fl]: https://support.google.com/families/answer/7103413
[g-fl-share]: https://support.google.com/families/answer/7307202
[g-fl-stop]: https://support.google.com/families/answer/9055704
[g-fl-13]: https://support.google.com/families/answer/7106787
[g-age]: https://support.google.com/accounts/answer/1350409
[g-fh]: https://support.google.com/android/answer/15992026
[bark-fl]: https://support.bark.us/hc/en-us/articles/4416605520397
[bd-google]: https://www.bitdefender.com/en-us/blog/hotforsecurity/google-backtracks-on-teen-parental-controls-after-public-backlash
[aj-google]: https://www.aljazeera.com/economy/2026/1/14/child-rights-org-says-google-undermines-parental-control-of-child-accounts
[a-fs]: https://support.apple.com/en-us/105107
[a-share]: https://support.apple.com/en-us/105104
[a-guide]: https://support.apple.com/guide/iphone/share-locations-family-locate-lost-devices-iph6231f621a/ios
[a-region]: https://support.apple.com/125666
[a-remove]: https://support.apple.com/102634
[a-leave]: https://support.apple.com/102652
[a-pc]: https://support.apple.com/ht201304
[a-forum]: https://discussions.apple.com/thread/253918150
[a-ps]: https://support.apple.com/guide/personal-safety/ips05ede4573/web
[a-2025]: https://www.apple.com/newsroom/2025/06/apple-expands-tools-to-help-parents-protect-kids-and-teens-online
[l-share]: https://support.life360.com/hc/en-us/articles/23053695148823-Share-My-Location
[l-history]: https://support.life360.com/hc/en-us/articles/23053602225559-Location-Drive-History
[l-bubbles]: https://support.life360.com/hc/en-us/articles/23053376685463-Life360-Bubbles-Feature
[l-control]: https://www.life360.com/trust-safety/members-control
[l-age]: https://www.life360.com/blog/age-of-independence
[l-press]: https://www.life360.com/press/tiktok-teens-partner-with-life360-to-launch-new-bubbles-feature
[tc-bubbles]: https://techcrunch.com/2020/10/12/family-tracking-app-life360-launches-bubbles-a-location-sharing-feature-inspired-by-teens-on-tiktok
[markup]: https://themarkup.org/privacy/2021/12/06/the-popular-family-safety-app-life360-is-selling-precise-location-data-on-its-tens-of-millions-of-user
[fw-share]: https://support.familywall.com/en/support/solutions/articles/47001239510-share-your-location-with-one-or-several-members
[snap]: https://newsroom.snap.com/new-location-sharing-features-family-center
[ms-fs]: https://support.microsoft.com/en-gb/account-billing/set-up-family-location-sharing-796dfbde-1055-86ca-06a6-bb519053d200
[ms-forum]: https://www.elevenforum.com/t/end-of-support-for-location-and-drive-safety-in-microsoft-family-safety-on-nov-29-2024.20441/
[gdpr]: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679
[pl-16]: https://www.pit.pl/aktualnosci/przetwarzanie-danych-osobowych-dzieci-i-ich-ochrona-950147
[krio95]: https://lexlege.pl/krio/art-95/
[uodo-geo]: https://nowybiuletyn.uodo.gov.pl/dzieci-pod-cyfrowa-opieka-geolokalizacja-w-sluzbie-rodzicielskiej-czujnosci/
[gc25]: https://digitallibrary.un.org/record/3906061/files/CRC_C_GC_25-EN.pdf
[lindqvist]: https://curia.europa.eu/juris/liste.jsf?num=C-101/01
[rynes]: https://curia.europa.eu/juris/liste.jsf?num=C-212/13
[kk190a]: https://www.lexlege.pl/kk/art-190a/
