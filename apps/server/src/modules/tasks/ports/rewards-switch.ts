/**
 * Whether the rewards module is on now, which tasks' approval and points follow
 * (docs/rewards/spec.md, While Rewards is off): while it is off, marking done never waits for
 * approval and adds no points, and a task can't be given points above 0.
 */
export interface RewardsSwitch {
  isOn(): boolean;
}
