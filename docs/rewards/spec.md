# Rewards spec

Rewards is a module for points and what they buy: members earn points by doing
tasks, Parents add or take away points by hand, and members spend them on
rewards. Open questions are in the [README](README.md#open-questions).

## The module

- Key `rewards`. It **requires Tasks** (`requires: ["tasks"]`,
  [modules 0016](../modules/decisions/0016-required-modules.md)): it can't be
  switched on while Tasks is off, and switching Tasks off switches it off too.
  Switching Tasks back on leaves Rewards off until an admin switches it on.
- **Role defaults** are the same as Tasks': a Parent starts with edit, a Child
  with view ([accounts 0017](../accounts-and-access/decisions/0017-role-defaults-per-module.md)).
- **Its code** lives in `apps/server/src/modules/tasks/rewards/`, whose only
  entry point is the `rewardsModule` factory. **Its tables** keep their names:
  `task_rewards`, `task_reward_purchases` and `task_points_entries`. Both are
  deliberate: points are written in the tasks transaction when a task is
  approved, so the code shares the tasks folder and the tables keep the
  `task_` prefix. Moving the folder to `modules/rewards` later is only a move.
- Migration `0046_rewards_module` gave every member the permission on Rewards
  they had on Tasks, moved the stored reward notifications and their settings
  to the new type names, and switched Rewards off for a family that had Tasks
  off.

## Points

How a task earns points (approval, whose points, undo) is in
[tasks](../tasks/spec.md#doing-a-task-approval-and-points).

- **Setting a task's points:** only a Parent, 0 to 100; a task a Child makes
  has 0, and a private task always has 0. The `points` field is the task's
  ([tasks 0011](../tasks/decisions/0011-approval-and-points-as-built.md)).
- **By hand:** a Parent adds or takes away points from a member who isn't
  removed, with a reason: the amount is -1000 to 1000, not 0, and the reason
  1–200 characters.
- **Who sees points:** each member sees their own total and history; a Parent
  sees everyone's, listed by display name with 0 for no entries. A Child asking
  for another member's history gets 403. A total may go below zero.
- **Points history:** every change to a member's points is kept: approvals
  (`task-approved`), undone approvals (`approval-undone`), changes by hand
  (`by-hand`), rewards bought (`reward-bought`) and refunded
  (`reward-refunded`). An entry keeps the task's title and stays when the task
  is deleted. Newest first, 30 a page, by an opaque cursor.

## Rewards and purchases

From [tasks 0004](../tasks/decisions/0004-rewards.md):

- Parents create, edit, switch off and delete rewards: a name, a description
  and a cost in points.
- Any member spends points on an active reward they can afford; the points
  are taken at once.
- A Child's purchase waits until a Parent marks it given, or turns it down
  and the points come back. A Parent's is given at once.
- **Limits:** a reward's name is 1–80 characters once trimmed, its
  description up to 500, and its cost a whole number of points from 1 to
  10,000.
- **Switched off:** a switched-off reward can't be bought. Members see only
  active rewards; Parents see switched-off ones too, marked as off.
- **Can afford:** a member's total is at least the cost. A total may already
  be below zero after an undo, and then nothing is affordable. Buying checks
  the total and takes the points in one transaction, so two purchases can't
  spend the same points.
- **A purchase keeps** the reward's name and cost from when it was bought.
  Editing a reward never changes its purchases; deleting it keeps them, no
  longer linked to it, and one still waiting may still be given or turned
  down.
- **Turning down** needs no reason; the purchase's own points go back.
  Deciding a purchase already given or turned down is refused.
- **Who sees purchases:** a member sees their own; a Parent sees everyone's.
- **Points history:** buying writes a `reward-bought` entry taking the cost,
  and turning down a `reward-refunded` entry giving it back, each naming the
  purchase.
- **Removed members:** their purchases stay in the history. A waiting one
  leaves the Parents' waiting list, and the Parents' notifications about it
  are withdrawn.

## While Rewards is off

Tasks stays on; these are the rules while Rewards alone is off:

- **Marking a task done** never waits for approval and adds no points.
- **Creating or changing a task** with points above 0 is refused with 409
  `points-need-rewards`. The `points` field stays on tasks; 0 is accepted.
- **Tasks already waiting for approval** stay waiting. A Parent can approve
  them or send them back; approving adds no points.
- **Undo** reads the points history for that task, not the task's points
  alone, and takes back only what was actually added. A task's
  `pointsAdded` field answers that sum, so a client offers a Child Undo on
  a task done with points while Rewards was off, which added none.
- Rewards' routes answer 404 `module-switched-off`, and its navigation,
  screens, notifications and live events are gone
  ([modules](../modules/spec.md#switching-a-module-on-or-off)).
- **Nothing is deleted.** Switched back on, Rewards shows its totals,
  history, rewards and purchases exactly as they were.

## Routes

Under `/api/v1/rewards`:

| Route | What |
|---|---|
| `GET /points` | totals: one's own, or everyone's for a Parent |
| `GET /points/:memberId/history` | a member's points history |
| `POST /points/:memberId/adjustments` | add or take away points by hand |
| `GET`, `POST /` | list rewards; make one |
| `PATCH`, `DELETE /:rewardId` | change, switch off or on, or delete a reward |
| `POST /:rewardId/purchases` | buy a reward |
| `GET /purchases` | purchases: one's own, or everyone's for a Parent |
| `PUT /purchases/:purchaseId/given`, `/turned-down` | decide a waiting purchase |

Every route needs view on Rewards; the Parent-only ones check the role too.

The web screens are `/rewards` and `/rewards/points`; the old `/tasks/rewards`
and `/tasks/points` redirect to them.

## Notifications

- **`rewards.reward-purchase-waiting`**, "A Child's reward purchase is
  waiting": sent to every Parent when a Child buys a reward, with the
  Child's name, the reward and its points. Withdrawn once the purchase is
  given or turned down, or its buyer is removed. A Parent's own purchase,
  given at once, sends nothing.
- **`rewards.purchase-given`**, "Your purchase was given": sent to the Child
  when a Parent marks their purchase given.
- **`rewards.purchase-turned-down`**, "Your purchase was turned down": sent to
  the Child, with the points given back.
- The three link to `/rewards` and are visible only to the buyer and Parents.
  Their texts keep their keys (`notifications.rewardPurchaseWaiting.title` and
  so on), in the `rewards` namespace.
- Each member may switch each off in their notification settings
  ([notifications](../notifications/spec.md)).

## Live updates

- Events, ids only: `rewards.points-changed`, `rewards.reward-changed` (a
  reward made, changed, switched off or on, or deleted) and
  `rewards.purchase-changed` (bought, given or turned down)
  ([live-updates](../live-updates/spec.md)).
- **Audiences:** `points-changed` reaches the member whose points changed and
  every Parent; `reward-changed` every member with view; `purchase-changed`
  the buyer and every Parent.

## Who may do what

| Action | Needs |
|---|---|
| See one's own points, history and purchases; buy a reward | view |
| See everyone's points and purchases | a Parent |
| Add or take away points by hand | a Parent |
| Manage rewards; mark a purchase given or turn it down | a Parent |

Setting a task's points and approving are tasks' actions
([tasks](../tasks/spec.md#who-may-do-what)).

## On the phone

The mobile app's Rewards behave as the web's, with the same rules and
permissions ([mobile-app design 9.5](../mobile-app/design/mobile-app.html#s-tasks-rewards)).

- **Rewards** has no tab or row of More: the trophy on Tasks opens it, and so
  do `/rewards` links, such as a purchase's notifications.
- **A Child** sees their total, with the points still waiting for approval
  beside it, the active rewards and their own purchases. A reward they can
  afford has Buy; one they can't says how many more points it needs.
- **A Parent** sees everyone's totals, the purchases waiting to be handed
  over with Mark given and Turn down, and the switched-off rewards marked as
  off. Manage rewards, in the overflow, makes, edits, switches off and deletes
  them.
- **Buying, giving and turning down** each ask first in a dialog, and a
  snackbar says how it went.
- **Points history** opens from the top bar, for the member's own, or from a
  total, for a Parent. It loads 30 at a time as it scrolls. A Parent adds or
  takes away points there, with a reason.
- **Changes by others** arrive live. While Rewards is off, its screens say it
  is switched off; a Child opening a Parent's screen sees it isn't available.
