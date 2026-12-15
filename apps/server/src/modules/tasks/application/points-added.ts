import type { Task } from "../domain/task.ts";
import type { TaskPoints } from "../ports/task-points.ts";

/**
 * The points each task added to its points member that no undo has taken back, as its points
 * history shows: none for a task done while Rewards was off (docs/rewards/spec.md, While Rewards
 * is off). It tells a client whether only a Parent may undo the task, as `mayUndoDone` decides.
 */
export class PointsAdded {
  readonly #points: Pick<TaskPoints, "addedForEach">;

  constructor(points: Pick<TaskPoints, "addedForEach">) {
    this.#points = points;
  }

  /**
   * What each of the family's tasks added, read at once. Only a done task with points can have
   * added any, as the points lock keeps them, so only those are read.
   */
  of(familyId: string, tasks: readonly Task[]): (task: Task) => number {
    const read = tasks.filter((task) => task.status === "done" && task.points > 0);
    const added = this.#points.addedForEach(
      familyId,
      read.map((task) => task.id),
    );
    return (task) => added.get(task.id) ?? 0;
  }
}
