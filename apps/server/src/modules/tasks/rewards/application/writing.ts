import type { Clock } from "../../ports/clock.ts";
import type { TransactionRunner } from "../../ports/transaction-runner.ts";
import type { Members } from "../ports/members.ts";
import type { PointsRepository } from "../ports/points-repository.ts";
import type { RewardChanges } from "../ports/reward-changes.ts";
import type { RewardNotifications } from "../ports/reward-notifications.ts";
import type { RewardRepository } from "../ports/reward-repository.ts";

/**
 * What a service that changes points, rewards or purchases is built with. Its transactions are
 * tasks', on the same connection, as tasks writes points when it approves a task.
 */
export interface RewardsWriting {
  readonly points: PointsRepository;
  readonly rewards: RewardRepository;
  readonly transactions: TransactionRunner;
  readonly changes: RewardChanges;
  readonly notifications: RewardNotifications;
  readonly members: Members;
  readonly clock: Clock;
}
