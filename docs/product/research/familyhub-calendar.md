# familyhub.pl: calendar

familyhub.pl's "Calendar" ("Kalendarz"), NotHomeAlone's events: a shared family calendar
with categories, repeats, reminders, surprise events hidden from chosen members,
and after-event ratings, photos and gift planning.
Facts only, as seen on 2026-12-12; how they were gathered is in the [overview](familyhub-overview.md#how-this-was-gathered).

## Screens

- **Calendar** (`/calendar`): "{family} family calendar"; views "Day",
  "3 Days", "Week", "Month" and "List"; "Today"; "Add event"; a filter by
  member ([code], [texts]).
- **Side lists:** "Live Events" (happening now), "Upcoming" (7 days, 14 days
  or a month), "Completed" / "Recent (7 days)", "Events this month"
  ([texts]).
- **Add / edit event** dialog: "Title", start and end date and time, "All
  day", "Category", "Visibility", "Location" ("Address or place name"),
  "Description" with an "advanced editor", "Assign To" (members), "Repeat",
  reminders, colour, "Surprise for (hide from)" ([code], [texts]).
- **Event details** dialog: all fields, "Created by", "Reminders",
  "Comments", "Event Memories" (rating, feedback, photos), "Gift Planning",
  "Send to chat" ([texts], [config]).
- **Manage Reminders:** "Enable reminders for this event", a list of active
  reminders, "Add reminder" ([texts]).
- **Plan with AI** ("Event preparations"): event name, date and details ›
  "Prepare checklist" › pick tasks › "Add selected tasks" ([code]).
- **Dashboard:** "Upcoming Events" (next 7 days) and "Upcoming Birthdays"
  ("Turns {age}") ([texts]).

## Main flows

1. **Add an event:** "Add event" › title, dates, all-day, category,
   visibility, location, description, members, repeat, reminders › save. The
   family is notified: "{name} created "{event}"" ([code], [texts]).
2. **Repeat:** "Repeat": "Does not repeat", "Daily", "Weekly", "Monthly",
   "Yearly", with an optional "End repeat date" ([texts]).
3. **Delete a repeating event:** "Only this event", "This and all future
   events" or "All events in this series" ([texts]).
4. **Reminders:** "When event starts", or {n} minutes, hours, days or weeks
   before, or "Custom..."; a duplicate is refused ([texts]).
5. **Surprise event:** pick who it is hidden from; everyone else sees it
   ([faq], [code]).
6. **Comment** on an event, with `@` mentions ([texts]).
7. **After the event:** participants rate it, write feedback and add photos
   ("Event Memories", "Average rating") ([faq], [texts]).
8. **Gift planning:** "Suggest Gift" (title, description, estimated cost,
   link) › members "Contribute" an amount › "Mark as Paid" › the organizer
   confirms; shows "Estimated total" and "Still needed" ([texts]).
9. **Plan with AI:** describe the event › the app drafts a checklist of
   tasks with due dates › add the chosen ones to tasks. The text warns the
   description goes to an AI service ([code]).
10. **Share to chat:** "📅 {title}", "🕒 {date}", "📍 {location}" and a link
    ([config]).
11. **Offline:** events saved offline sync later ([texts]).

## Data fields

- **Event:** family, title, description, location, category, all day,
  visibility, start, end, assigned members, surprise for (members), repeat
  rule, reminders, colour, created by ([code]).
- **Categories:** Event, Birthday, Anniversary, Appointment, Sport, Meeting,
  Bill, Holiday, Daily, Custom ([texts]).
- **Visibility:** "Everyone" or "Parents only" on the form; "Custom" is named
  in the plans ([code], [config]).
- **Event feedback:** rating, comment, photos; **event comment**; **gift
  suggestion** and **contribution** (amount, paid/pending) ([config]).
- Repeats are one stored event; each occurrence is computed for display
  ([texts], [code]).

## Sharing and who sees what

- Events belong to the family; members see them unless "Parents only" or the
  surprise hides them ([code], [faq]).
- Rights: "Can create events", "Can edit own/others' events", "Can delete
  own/others' events", "Can see private events" ([texts]).

## Notifications

- New event, "📅 Reminder: "{event}" starts {time}", "🎉 Event Starting!",
  "{name} commented on "{event}"", "{name}'s birthday is coming up!"
  ([texts]).
- Settings: "Calendar Events" switch, global and per family; quiet hours
  ([texts]).

## Mobile vs web

- One screen for both; no phone-only or computer-only action in the screen
  code ([code]).

## Limits

- In the current free mode the calendar is open to all. In the paid mode
  (off now) the free plan saw 7 days back and 30 days ahead, and surprise,
  comments, feedback and gift planning were "Ultimate" ([config], [texts]).

## Not seen

- Where the birthdays on the dashboard come from.
- Import or export (iCal, Google Calendar) and calendar subscriptions.
- Whether tasks with due dates show on the calendar.
- How "Daily" as a category differs from a daily repeat.

## Sources

[code]: https://familyhub.pl/assets/Calendar-CbApNii7.js
[faq]: https://familyhub.pl/faq
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js

- [Calendar screen code][code], `/calendar`, fetched 2026-12-12.
- [FAQ][faq]: "Calendar & Events".
- [App code and texts][texts]: texts, event details dialog, share message,
  plan limits.
