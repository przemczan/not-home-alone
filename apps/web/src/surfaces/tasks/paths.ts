import { TASKS_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The tasks screen, with its three views. */
export const tasksPath: string = `/${TASKS_MODULE_KEY}`;

/** The screen that makes a task. */
export const newTaskPath: string = `${tasksPath}/new`;

/** One task's screen. */
export function taskPath(taskId: string): string {
  return `${tasksPath}/${encodeURIComponent(taskId)}`;
}

/** The points totals and history; a fixed path, so "points" is never read as a task's id. */
export const pointsPath: string = `${tasksPath}/points`;

/** The rewards and purchases; a fixed path, so "rewards" is never read as a task's id. */
export const rewardsPath: string = `${tasksPath}/rewards`;
