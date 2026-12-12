# familyhub.pl: overview

How familyhub.pl forms a family and handles members, roles, platforms,
languages and pricing, and which features it has beyond the initial five.
Facts only, as seen on 2026-12-12; what NotHomeAlone copies is for "Grilling: product scope".

## How this was gathered

- familyhub.pl is one single-page web app: its public pages (home, FAQ,
  pricing, about, install) and its signed-in screens all ship as public
  JavaScript from the site ([home]). No account was made.
- Public pages were read as their text ([faq], [pricing], [about], [install]).
- The signed-in screens can't be seen without an account, so their screens,
  flows and fields were read from the public code each screen ships
  (linked per note) and the app's text in every language ([texts]).
  Facts from that code say "screen code". The code files are named by
  version hash, so the links break when the site is updated.
- Which features are on is set by the site's app settings, which every public
  page loads; on 2026-12-12 they read: free mode on, ads on, modules on:
  calendar, tasks, shopping lists, notes, chat, games; off: finances, location,
  stories, swipe; limits: 1 own family, 2 families in all, 6 people per family
  ([faq] shows exactly these, [config]). The FAQ hides its answers on
  features that are off; their text is still in the app's texts ([texts]).
- No Google Play or App Store listing and no published review of familyhub.pl
  was found; the site links to none ([install]).

## The family and account model

- **Sign-in:** email and password, or Google ([config]).
- **Family:** a "family" is the shared space; every module works inside the
  family the member has chosen. A new account creates a family or joins one
  by invitation ([faq], [create-code]).
- **Creating a family:** two steps: a name ("e.g., The Smith Family"), then a
  "Family Type": "Nuclear Family", "Extended Family", "Blended Family" or
  "Friends & Groups" (friends, roommates, teammates) ([create-code], [texts]).
  The member who creates it is its "Founder" ([texts]).
- **Several families:** a member may belong to more than one family and picks
  one at sign-in ("Select a Family"), with an option "Set as default
  (auto-login)" ([texts], [select-code]). Free limits: 1 own family,
  2 in all, 6 people per family ([faq]).
- **Invitations:** in "Family Settings" › "Members", "Invite member" takes an
  email, a role and a relationship. The person gets an email and an
  "Invitation link" that can also be copied and shared. Invitations expire;
  pending ones can be cancelled ([faq], [family-code], [invite-code]).
- **Roles:** "Admin" (full control of family settings), "Parent" (manages
  tasks, events and finances), "Teen" (limited access, earns points), "Child"
  (basic access, rewards need a parent's approval) ([faq]).
- **Relationship:** each member also has a relationship to the family, such as
  "Mother", "Son", "Grandmother", "Stepbrother", "Partner" or "Other"
  ([texts]).
- **Permissions:** per member, on top of the role: feature access (chat,
  calendar, tasks, shopping, notes, finances, location, stories, swipe) and
  fine-grained rights such as "Can delete others' messages", "Can edit others'
  events", "Can assign tasks", "Can check items", "Can invite members",
  "Can create chat rooms", "Can manage permissions" ([texts]).
- **Children:** no separate child accounts were seen; a child is a member
  with the "Child" role ([faq]) (**Not seen:** how a child without email
  signs up).
- **Removing a member:** "Remove member", with a confirmation ([texts]).
- **Account:** profile with avatar and a public profile page
  `/profile/:username` ([config]); data export as JSON and account deletion
  with a 30-day grace period ([faq]).

## Platforms

- One web app, installable as a PWA on Android (Chrome), iPhone/iPad (Safari,
  iOS 16.4+) and desktop (Chrome, Edge); "No app store download needed"
  ([install]).
- Push notifications work only in the installed app on iOS, and in
  Chrome/Edge on Android and desktop ([install]).
- Works offline: changes made offline are saved and sent when the connection
  returns ("saved offline - will sync when online") ([about], [texts]).
- The phone and the computer run the same screens, laid out for the screen
  size; the screen code has no mobile-only or web-only feature ([config]).

## Languages

- The app ships in Polish (default), English, German, Spanish, French,
  Portuguese and Japanese; Polish until the member picks another
  "Language" in Settings ([config], [texts]).

## Pricing

- Now: free, "no card, no hidden fees", with ads; every available feature is
  free within the limits above ([faq], [home]).
- The site can also run in a paid mode, which on 2026-12-12 was switched off:
  "Free" (1 family, 4 members, limits such as 3 shopping lists of 5 items and
  5 tasks, ads), "Trial" (90 days of everything, no card) and "Ultimate"
  (19.99 PLN a month or 199 PLN a year: unlimited, no ads, chat rooms,
  surprise events, gift planning, comments and more) ([texts], [config]).
  In free mode every member gets the "Ultimate" features except the family
  limits and ads ([config]).

## Features outside the initial five

- **Dashboard:** "Today at a glance": today's events, overdue tasks, items to
  buy, upcoming birthdays, quick actions ([texts]).
- **Points, badges, streaks and rewards** with a monthly leaderboard and a
  "Rewards Marketplace", part of tasks ([tasks note](familyhub-tasks.md)).
- **Family games:** chess and Battleship for two, "Państwa-Miasta"
  ("Categories") for two or more; live or at one's own pace; only with the
  family ([faq], [home]).
- **Finances** (off now): expenses, income, budgets per category, splits,
  recurring expenses, multi-currency ([about], [texts]).
- **Location** (off now): a family map, manual "Share my location", precision
  levels, safe-zone alerts, history kept 0–30 days ([texts]).
- **Stories & gallery** (off now): short photo and video stories (videos up
  to 30 s), reactions, comments, highlights ([texts]).
- **Swipe game** (off now): the family swipes yes/no on movies, restaurants
  or activities until everyone agrees ([texts]).
- **Gift planning** on birthday events: gift ideas and money contributions
  ([calendar note](familyhub-calendar.md)).
- **Chat encryption** with a personal 4-digit PIN, and trusted devices
  ([chat note](familyhub-chat.md), [faq]).
- **Notifications centre** in the app, push notifications, per-type and
  per-family settings, quiet hours ([texts]).
- **Security log** of sign-ins and device changes ([faq]).
- **Blog** with family-life guides ([blog]).
- **Admin panel** for the site's owner: users, plans, ads, campaigns, pages,
  menus, revenue ([config]).

## Sources

[home]: https://familyhub.pl/
[faq]: https://familyhub.pl/faq
[pricing]: https://familyhub.pl/pricing
[about]: https://familyhub.pl/about
[install]: https://familyhub.pl/install
[blog]: https://familyhub.pl/blog
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js
[create-code]: https://familyhub.pl/assets/CreateFamily-BWHrK0nH.js
[select-code]: https://familyhub.pl/assets/SelectFamily-C75RiXq2.js
[family-code]: https://familyhub.pl/assets/FamilySettings-BUvS6kh_.js
[invite-code]: https://familyhub.pl/assets/AcceptInvitation-sUmHOa6r.js

- [Home page][home], [FAQ][faq], [Pricing][pricing], [About][about],
  [Install][install], [Blog][blog]: public pages.
- [App code and texts][texts]: the main code file, holding the app's text in
  all seven languages, the sign-in, the app settings it loads and the
  routes. Fetched 2026-12-12.
- Screen code: [create family][create-code], [select family][select-code],
  [family settings][family-code], [accept invitation][invite-code].
