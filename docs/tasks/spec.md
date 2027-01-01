# Tasks spec

Tasks is a module for things to do in the family: what a task holds, who sees
and gets it, recurring tasks, approval, comments, reminders, and who may do
what. Points and rewards are the [rewards](../rewards/spec.md) module's. Open questions are in the [README](README.md#open-questions).

## The module

- It is one of the five initial modules, and can be switched off for the
  whole instance ([modules](../modules/spec.md)).
- Members use it, each with their own account
  ([accounts-and-access](../accounts-and-access/spec.md)).
- familyhub.pl's tasks are the model; which features are in now and later is
  in [product 0009](../product/decisions/0009-tasks-scope.md).

## A task

- A task holds a title, description, category, priority, one assignee or
  "anyone", and a due date ([product 0009](../product/decisions/0009-tasks-scope.md)),
  with an optional **due time** ([0006](decisions/0006-reminders.md)), and
  points ([0003](decisions/0003-approval-and-points.md)). The assignee shows
  in their member colour ([design-system 0007](../design-system/decisions/0007-member-colours.md)).
- It may hold a **checklist**: ordered steps, each a text and a tick, with no
  assignee, date or points of their own. A task can be marked done whatever
  its steps ([0001](decisions/0001-checklist.md)).
- Views: "My tasks", "All" and "Completed"; comments with @mentions; send a
  task to chat ([product 0009](../product/decisions/0009-tasks-scope.md)).
- **Send to chat:** a task's ⋯ menu holds "Send to chat", before Delete. It
  posts a link to the task in a conversation the member picks
  ([chat](../chat/spec.md#send-to-chat)). It is hidden on a private task,
  while chat is switched off, and for a member without edit on chat. It needs
  a connection.
- **Fields as built** ([0009](decisions/0009-tasks-core-as-built.md)):
  - category: homework, cleaning, cooking, outdoor, pet-care, self-care,
    shopping or other, by default other;
  - priority: low, medium or high, by default medium;
  - due date and time: optional, wall-clock in the family's time zone; a due
    time needs a due date;
  - limits: a title of 1–120 characters, a description of at most 2000, at
    most 50 steps of 1–200 characters;
  - points: 0 to 100, 0 by default; a private task always has 0
    ([0011](decisions/0011-approval-and-points-as-built.md));
  - status: open, waiting for approval or done.
- **The views as built** ([0009](decisions/0009-tasks-core-as-built.md),
  [0011](decisions/0011-approval-and-points-as-built.md)):
  - **My tasks:** the open and waiting tasks given to me, without "anyone"
    tasks;
  - **All:** every open and waiting task I can see; a Parent's All has a
    "Waiting for approval" filter;
  - **Completed:** the done tasks I can see, newest done first, 30 a page;
  - open tasks are ordered by due date (none last), then priority (high
    first), then when they were made.

## Who sees a task

- Every task has an owner, the member who made it, or the
  [connection](../integrations/home-assistant.md#creating-a-task) that did, such
  as Home Assistant. A connection's task is always shared. A task is **shared** by
  default: every member with view on tasks sees it
  ([0007](decisions/0007-private-tasks.md)).
- The owner may make a task **private** when they make it: only they see it,
  never a Parent or an admin
  ([accounts 0011](../accounts-and-access/decisions/0011-permissions-and-item-ownership.md)).
  A private task is never given to anyone else and has no points.
- The owner may share a private task later; a shared task stays shared.
- Tasks aren't shared with chosen members.
- **Links from other modules** reach a task the member sees, done ones too,
  show its title and open `/tasks/<id>`
  ([modules 0017](../modules/decisions/0017-links-as-built.md)).

## Giving a task

- Any member with edit on tasks may give a shared task to any member with
  view or edit on tasks, themselves included, or to **"anyone"**
  ([0005](decisions/0005-giving-tasks.md)).
- A member with none on tasks can't be given one, nor a removed member.
- A private task stays given to its owner.
- A removed member's open shared tasks stay given to them, shown as removed;
  anyone with edit can give them to someone else.

## Recurring tasks

From [0002](decisions/0002-recurring-tasks.md):

- **Rules:** every N days; every N weeks on chosen weekdays; every N months
  on a day of the month; every N years. A series ends never, on a date, or
  after N times.
- **One open copy at a time.** The next copy is made when the current one is
  marked done, not when it is approved.
- Its due date is the next schedule date after the later of the current
  copy's due date and today: a late chore leaves no overdue copies, and an
  early one doesn't bring the next forward.
- Undoing "done" removes the next copy it made, as long as nobody has changed
  that copy yet.
- Deleting a copy asks: this one only, or the whole series.

As built ([0010](decisions/0010-recurring-as-built.md)): "today" is read in the
family time zone, a day of the month past the month's end falls on its last
day, undo keeps a copy someone changed, and deleting the open copy alone makes
the next one.

## Doing a task, approval and points

- **Marking done:** the member a task is given to, or for an "anyone" task
  any member, with view or edit. Marking done a task given to another member
  needs edit, the default ([0008](decisions/0008-edit-and-delete.md)).
- **Whose points:** the member a task is given to gets its points; whoever
  marks an "anyone" task done gets its points.
- **Approval** ([0003](decisions/0003-approval-and-points.md),
  [0011](decisions/0011-approval-and-points-as-built.md)):
  - a task waits for approval when it has points, a Child marks it done and
    the member who gets the points is not a Parent; any Parent approves it,
    and the points are added, or sends it back with a reason, and it is open
    again;
  - any other finished task is done at once, and its points, if any, are
    added then; a Parent marking a Child's task done counts as approving it;
  - a task is open, waiting for approval or done.
- **Sending back a recurring task:** the next copy it made is removed when
  nobody changed it. The next copy is made when a copy is marked done, waiting
  included, never on approval.
- **Undoing done:** before approval, the member who marked it done or a
  Parent; after the points were added, only a Parent, and the points are taken
  back ([0008](decisions/0008-edit-and-delete.md)).
- **Points:** only a Parent sets or changes a task's points, 0 to 100; a task
  a Child makes has 0. A task's points change only while it is open or
  waiting.
- Points totals, the points history and changes by hand are in
  [rewards](../rewards/spec.md#points).
- **While Rewards is off** ([rewards](../rewards/spec.md#while-rewards-is-off)):
  marking done never waits for approval and adds no points; a task with
  points above 0 can't be made or changed (409 `points-need-rewards`); tasks
  already waiting stay waiting, and a Parent may approve them, adding no
  points, or send them back; undo takes back only the points the history
  shows were added for that task.

## Rewards

Moved to the [rewards](../rewards/spec.md#rewards-and-purchases) module.

## Comments

- **Who comments:** any member with view on tasks who sees the task. On
  another member's private task, listing, adding and deleting comments all
  answer `not-found`, as the task does.
- **A comment** is plain text, 1–2000 characters once trimmed; an empty or
  longer one is refused with `validation-failed` (422), as the server checks
  it after trimming. It can't be changed, only deleted.
- **Mentions** are stored in the text as the token `<@memberId>`, never as
  the name, so a renamed member shows their new name
  ([design-system 0014](../design-system/decisions/0014-comments-and-mentions.md)).
  Every member mentioned must be of the family, a removed member too;
  otherwise the comment is refused with `unknown-mention` (422) and nothing is
  saved.
- **Mention candidates** in the app are the members the task can be given to,
  without the author. A private task has none, as only its owner sees it.
- **Deleting** a comment is for its author, a Parent or an admin.
- **Listed** oldest first, all at once, with no paging.
- **Live:** adding and deleting a comment send `tasks.comment-added` and
  `tasks.comment-deleted` to everyone who sees the task.
- **Recurring tasks:** a comment stays on the copy it was written on; the
  next copy starts with none. A comment doesn't count as changing a copy, so
  undoing done still takes back an unchanged next copy, with its comments.
- **Notifications:** only the members mentioned are told, never the author.
- **Deleting a task** deletes its comments.
- **Removed members:** their comments on shared tasks stay, under their name
  marked as removed; those on their private tasks go with the tasks.

## Reminders

From [0006](decisions/0006-reminders.md):

- Each member sets one reminder in their own tasks notification settings, for
  tasks given to them:
  - a task with only a date: on the due day at a time they choose, by
    default 08:00;
  - a task with a due time: a chosen time before it, by default 1 hour.
- "Anyone" tasks remind nobody; they show on the Today screen
  ([product 0011](../product/decisions/0011-across-modules.md)).
- No reminders are set per task.
- Delivery: worked out in time zones as below and stored in UTC, sent
  by the [notifications](../notifications/spec.md#reminders) domain, checked
  again when sent, and held back from push in quiet hours
  ([notifications 0002](../notifications/decisions/0002-reminder-scheduling.md),
  [0003](../notifications/decisions/0003-quiet-hours-and-settings.md)).

As built ([0012](decisions/0012-reminders-as-built.md)):

- The setting is a time on the due day (default 08:00) for date-only tasks and
  minutes before the due time (0, 5, 10, 15, 30, 60, 120, 180 or 1440; default
  60) for timed tasks. There is no "off" in it: the member switches the
  `task-reminder` notification off in Account › Notifications.
- A date-only task is reminded at that time in the member's time zone (their
  own, else the family's). A timed task is reminded that many real minutes
  before its due moment, read in the family time zone.
- Only the assignee of an open task with a due date is reminded, once. Done
  tasks, tasks waiting for approval, moments already past and overdue tasks
  get none.
- A change of the member's or the family's time zone re-times the reminders
  stored.

## Notifications

- **`tasks.task-reminder`**, "A task given to you is due": sent to the assignee at their
  reminder moment, with the task's title and, for a timed task, the due time.
  Its `itemVisibleTo` is the same as for `task-given`, and it links to the
  task.
- **`tasks.task-given`**, "A task was given to you": sent to the member a
  task is given to, when it is made or given. Never when they gave it to
  themselves, and never for "anyone" ([0009](decisions/0009-tasks-core-as-built.md)).
- Its `itemVisibleTo`: the task still exists and is shared, or is the
  member's own.
- **Withdrawn** from the previous assignee when the task is given to someone
  else or to "anyone", and from everyone when the task is deleted.
- **`tasks.task-waiting-for-approval`**, sent to every Parent when a task
  starts waiting for approval.
- **`tasks.task-approved`**, sent to the member who gets the points, with the
  points, unless they approved it themselves.
- **`tasks.task-sent-back`**, sent to the member who gets the points, with the
  reason.
- Each of the three is visible only while the member may see the task, and is
  withdrawn when the task is deleted. Approving or sending back withdraws
  nothing ([0011](decisions/0011-approval-and-points-as-built.md)).
- The reward purchase notifications are the
  [rewards](../rewards/spec.md#notifications) module's.
- **`tasks.mentioned`**, "Someone mentioned you in a comment": sent to each
  member a comment mentions, once however often they are mentioned, never to
  its author, with the author's name and the task's title, never the
  comment's text. It links to the task, and its item is the comment's id.
  Visible only while the comment is there and the member sees its task, so a
  mention on a private task tells nobody. Withdrawn when the comment or its
  task is deleted.
- Each member may switch each off in their notification settings
  ([notifications](../notifications/spec.md)).

## Live updates

- Events, ids only: `tasks.task-created`, `task-changed` (fields, checklist,
  giving, ticking a step), `task-done`, `task-undone`, `task-deleted`,
  `task-shown`, `task-status-changed` (approve and send back),
  `task-waiting-for-approval`, `task-approved` and `task-sent-back` (beside
  `task-done` or `task-status-changed`, for
  [connections](../integrations/home-assistant.md#events)), and
  `comment-added` and `comment-deleted`, each with the task's and the
  comment's ids ([live-updates](../live-updates/spec.md)). The points, reward
  and purchase events are [rewards](../rewards/spec.md#live-updates)'.
- **Audiences:** a private task's events, its comments' too, reach only its
  owner; a shared task's reach every member with view.
- Sharing a private task sends `task-shown` to every member with view. A
  shared task never turns private, so no event hides one.
- A repeated done, tick or share changes nothing and sends nothing.

## Today card

The card `due` on the Today screen ([modules](../modules/spec.md#today-cards)):

- **What it lists:** open tasks due today or overdue that are the member's own
  or for "Anyone", overdue first. At most 5, then "N more", which opens Tasks.
- **Which day is today:** the day in the family's time zone, counted exactly
  as the Tasks pages count it, not the device's. The card moves to the next
  day at midnight in that zone.
- **Reads:** only `listTasks`, so what the member may see is the Tasks list's.
- Kept current by the tasks' `liveQueries`. It has loading, empty and error
  states, in English and Polish.
- **In the mobile app** a "To do" section takes the card's place, with a tick
  and Undo on each row. "All N" counts the same tasks and opens Tasks.

## Who may do what

**Role defaults** ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)): a Parent starts with edit, a Child with view; an admin changes them per member, and a Parent a Child's.

Tasks departs from the default meaning of edit and delete
([modules 0011](../modules/decisions/0011-edit-and-delete-default.md)) as
[0008](decisions/0008-edit-and-delete.md) says. On a shared task:

| Action | Needs |
|---|---|
| Make, edit or give a task; mark done a task given to another member; tick the checklist of a task not given to oneself | edit |
| Mark one's own task done, undo it, tick its checklist | view |
| Mark an "anyone" task done | view |
| Comment | view |
| Send a task to chat (also needs edit on chat) | view |
| Delete a comment | its author, a Parent or an admin |
| Delete a task | its owner, a Parent or an admin; a connection's task, a Parent or an admin |
| Set a task's points; approve or send back; undo an approval | a Parent |

Points by hand, rewards and purchases are in
[rewards](../rewards/spec.md#who-may-do-what).

A private task is seen and changed only by its owner
([0007](decisions/0007-private-tasks.md)). The Parent-only actions are rows of
the [role table](../accounts-and-access/spec.md#roles-and-permissions)
([accounts 0018](../accounts-and-access/decisions/0018-tasks-parent-only-actions.md)).

## On the phone

The mobile app's Tasks follow the same rules and permissions as the web's, in
the app's [new design](../mobile-app/design/new-design.html) and its
[UI guidelines](../mobile-app/ui-guidelines.md). Points and Rewards show only
while the Rewards module is on ([Rewards on the phone](../rewards/spec.md#on-the-phone)).

- **Tasks** opens from More on the member's own tasks. Unlike the web's "My
  tasks", these include the ones anyone can do. The dock's options switch
  between Yours, Everyone, Waiting (a Parent's only) and Done, and open Points
  and rewards and the reminder time. Any but Yours shows as a chip under the
  header, which takes it off.
- **The list** groups open tasks by due day: Overdue, Today, This week, Later
  and No due date, by the family's day; This week runs to Sunday. Above them a
  Parent sees what waits for their approval, and a Child what was sent back,
  with the reason. A Child's tasks that wait for a Parent come after Today's.
  Done goes by day, newest first, and loads 30 at a time as it scrolls.
- **The dock's field** finds an open task by its name, or adds one for the
  member at once. The plus opens the empty form. Without edit, the field only
  finds.
- **Ticking** a task, or swiping it right, marks it done with an Undo snackbar,
  which offers Undo only where the [rules](#who-may-do-what) allow it; for a
  recurring task it says when the next copy is due.
- **Approving** is as quick for a Parent: a tap on the circle of a task that
  waits, or a swipe to the right, approves it with Undo. With two or more
  waiting, "Approve all" in the options approves them one after another and says
  it once, with one Undo for all. One that another Parent already decided on
  doesn't stop the rest.
- **A task** opens from the dock with its details, its steps to tick and Mark
  as done, or Approve and Send back for a Parent. Its comments, with their
  count, are beside that button, and Edit, Share and Delete are in its options.
  Send back asks for a reason. Deleting a recurring task asks whether to delete
  only this one or the whole series. A task deleted elsewhere says so.
- **The form** opens from the dock too, with the fields most tasks need first
  and the others under "Add more". It asks before throwing away changes. A
  Parent sets a shared task's points there while it is open or waiting.
- **A Child** who ticks a task with points gets the "Well done" panel, saying
  whether the points were added or come once a Parent has taken a look, with
  "It isn't done yet" while they may undo it. While they wait, it shows the
  points now and once approved.
- **Comments** mention the task's assignees as on the web.
- **When to remind you** opens from Tasks' options, and is in Settings ›
  Notifications too, at the top of Tasks. Reminders arrive as push
  notifications from the server; the phone schedules none.
- **Offline**, what was loaded can be read, with when it was loaded, and nothing
  can be added.
- **Today** shows the To do section, and the Tasks tile in More has the number
  of tasks due today. Changes by others arrive live, and a `/tasks/<id>` link
  opens the task. Closing it goes back to where the link was; marked done,
  decided on or deleted, Tasks stays to say so, with Undo where it can be undone.
