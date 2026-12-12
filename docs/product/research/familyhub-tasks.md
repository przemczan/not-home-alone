# familyhub.pl: tasks

familyhub.pl's "Tasks" ("Zadania"): household chores assigned to members, with
categories, priority, due dates and points; a parent approves a child's
finished task, and points buy family-defined rewards.
Facts only, as seen on 2026-12-12; how they were gathered is in the [overview](familyhub-overview.md#how-this-was-gathered).

## Screens

- **Tasks** (`/tasks`): tabs "My Tasks" ("Tasks assigned to you"), "All"
  ("All pending tasks for {family}"), "Completed" and "Rewards"; "Add Task";
  the member's points, level and streak ("day streak") ([code], [texts]).
- **Task card:** title, category, priority, points, assignee, due date with
  "Due today" / "Overdue"; "Complete"; "Approve" for a parent ([code]).
- **Task details** dialog: all fields, "Created by", "Comments" ("Add a
  comment... Use @ to mention"), "Send to chat" ([texts], [config]).
- **Create / edit task** dialog: "Title" ("What needs to be done?"),
  "Category", "Priority", "Assign to" (a member or "Anyone"), "Points"
  (1–100), "Due date" (optional), "Description" ([code], [texts]).
- **Monthly Leaderboard:** members by points and tasks done this month, with
  streaks ([texts]).
- **Rewards Marketplace:** rewards with cost in points and icon; "Redeem";
  tabs for "Available", "Pending", "History", "Manage" ([code], [texts]).
- **Points Management** (parents and admins): "Adjust Points" with "Add" /
  "Subtract", an amount and a "Reason"; "Reset All" ([texts]).
- **Dashboard:** "Tasks Today" and complete-with-undo from "Today at a
  glance" ([texts]).

## Main flows

1. **Create a task:** "Add Task" › title, category, priority, assignee,
   points, due date, description › create. The assignee gets a notification
   ([code]).
2. **Complete:** "Complete" on a task › status "completed". If the member who
   finishes their own task is a parent or admin, points are added at once;
   otherwise "Done! Points will be added once a parent approves the task."
   ([code]).
3. **Approve:** a parent taps "Approve" › status "approved", points added,
   the member gets "✅ Task Approved … +{points} points" ([code], [texts]).
4. **Edit / delete** a task, with a confirmation for delete ([code]).
5. **Comment** on a task, with `@` mentions ([texts]).
6. **Redeem a reward:** "Redeem" › points are taken › request is "Pending" ›
   a parent approves (done) or rejects (points refunded) ([code], [texts]).
7. **Manage rewards:** create, edit, switch on/off, delete a reward ([code]).
8. **Plan with AI:** from a calendar event, "Plan with AI" ("Event
   preparations") turns a description such as "birthday at home for 12
   people…" into a checklist of tasks with due dates; the member picks some
   and "Add selected tasks" ([calendar-code]).
9. **Share to chat:** "Send to chat" sends "✅ {title}", the due date and
   points with a link back ([config]).
10. **Offline:** tasks created or completed offline sync later ([code]).

## Data fields

- **Task:** family, title, description, category, priority (low, medium,
  high), points, assigned to (one member or none = anyone), due date, status
  (pending, completed, approved, rejected), completed at, approved by,
  created by, created at ([code]).
- **Categories:** Homework, Cleaning, Cooking, Outdoor, Pet Care, Self Care,
  Shopping, Other ([texts]).
- **Member points:** total points, current streak, longest streak, level;
  a points history of changes with reasons ([code], [texts]).
- **Reward:** family, name, description, cost in points, icon, active,
  created by ([code]).
- **Redemption:** reward, member, points spent, status (pending, approved,
  rejected), approved by, approved at ([code]).
- **Badges:** unlocked at milestones (tasks done, streaks, points) ([faq]).

## Sharing and who sees what

- All of a family's tasks are visible to members with tasks access ("All");
  "My Tasks" filters to the member's own ([code]).
- Rights: "Can create tasks", "Can edit own/others' tasks", "Can delete
  own/others' tasks", "Can assign tasks", "Can see private tasks", "Can
  redeem rewards", "Requires approval" ([texts]).
- Only parents and admins approve tasks and manage points ([code], [texts]).
- Roles: "Teen" earns points; "Child" needs a parent's approval for rewards
  ([faq]).

## Notifications

- "{name} assigned you "{task}"", "Task "{task}" is due {time}!", task
  approved with points, "{name} redeemed "{reward}" for {points} points",
  reward approved or rejected, "You unlocked the "{badge}" badge!" ([texts]).
- Settings: "Tasks" and "Awards & Badges" switches ([texts]).

## Mobile vs web

- One screen for both; no difference seen in the screen code ([code]).

## Limits

- In the current free mode tasks, points and rewards are open to all. In the
  paid mode (off now) the free plan had 5 tasks and 2 rewards ([config]).

## Not seen

- Recurring tasks, subtasks, and more than one assignee.
- A "Rejected" path for tasks on the screen (the status exists; only
  "Approve" is shown).
- How badges are listed and which badges exist.
- What "private tasks" are: no private switch on the task form.

## Sources

[code]: https://familyhub.pl/assets/Tasks-B424cngR.js
[calendar-code]: https://familyhub.pl/assets/Calendar-CbApNii7.js
[faq]: https://familyhub.pl/faq
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js

- [Tasks screen code][code], `/tasks`, fetched 2026-12-12.
- [Calendar screen code][calendar-code]: "Plan with AI".
- [FAQ][faq]: "Tasks & Gamification" and roles.
- [App code and texts][texts]: texts, task details dialog, share message,
  plan limits.
