# 0009: Tasks scope

Which features tasks have now, later and never: familyhub.pl's chores with
approval, points and rewards, plus recurring tasks.

- **Status:** Amended by [0018](0018-outside-services-off-until-turned-on.md) ("Plan with AI" is no longer ruled out by privacy, and stays unbuilt), 2026-12-26. Agreed, 2026-12-12, in [Grilling: product scope](/tasks/d47f6b64-016d-453b-85dc-2bd5eea22390).

## Context

familyhub.pl's tasks are chores with points; a parent approves a finished
task, and points buy rewards. It has no recurring tasks
([research note](../research/familyhub-tasks.md)). The candidates from other
apps are in the [comparison](../research/other-apps-comparison.md#tasks). How
each feature works is for the [tasks](../../tasks/README.md) domain.

## Decision

**Now**

- A task holds a title, description, category, priority, one assignee or
  "anyone", and a due date.
- Views: "My tasks", "All" and "Completed".
- Comments with @mentions; send a task to chat.
- Recurring tasks (adapted: familyhub.pl has none; as in Todoist and Cozi).
- Chores with points: a parent approves a finished task, and points buy
  rewards the family defines.

**Later**

- Streaks, levels, badges and a monthly leaderboard.
- Chores tracked by when they were last done, not by a fixed date (Grocy).
- Natural-language due dates and repeats (Todoist).
- Tasks with a due date shown on the calendar (Nextcloud).
- Smart lists beyond "My tasks", such as "Planned" (Microsoft To Do).

**Out**

- "Plan with AI".

## Reasons

- Points with approval and rewards are what familyhub.pl offers children;
  chores repeat, so they need recurring tasks.
- The game layers on top of points can follow without changing the task.
- "Plan with AI" sends the family's plans to an outside AI service, against
  keeping the data on the family's server.

## Alternatives rejected

- **Leaner** (points, approval and rewards later): drops what makes chores
  work for children.
- **Fuller** (streaks, levels, badges and the leaderboard now): more to build
  before the basics are proven.
