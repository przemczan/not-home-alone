import type { Clock } from "../ports/clock.ts";
import type { CommentRepository } from "../ports/comment-repository.ts";
import type { FamilyCalendar } from "../ports/family-calendar.ts";
import type { Members } from "../ports/members.ts";
import type { PointsRepository } from "../ports/points-repository.ts";
import type { RewardRepository } from "../ports/reward-repository.ts";
import type { TaskChanges } from "../ports/task-changes.ts";
import type { TaskNotifications } from "../ports/task-notifications.ts";
import type { SeriesRepository } from "../ports/series-repository.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { TaskReminders } from "./task-reminders.ts";

/** What a service that changes tasks is built with. */
export interface TaskWriting {
  readonly tasks: TaskRepository;
  readonly series: SeriesRepository;
  readonly points: PointsRepository;
  readonly rewards: RewardRepository;
  readonly comments: CommentRepository;
  readonly transactions: TransactionRunner;
  readonly changes: TaskChanges;
  readonly notifications: TaskNotifications;
  readonly members: Members;
  readonly clock: Clock;
  readonly calendar: FamilyCalendar;
  /** Keeps each task's reminder in step with it, inside the change's transaction. */
  readonly reminders: TaskReminders;
}
