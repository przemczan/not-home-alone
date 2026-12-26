import type { ItemMadeThrough, TextWriter } from "../../../platform/modules/index.ts";
import type { Task } from "../domain/task.ts";

/** Who wrote a task's texts, as an assistant is told: its owner, or the connection that made it. */
export function writerOf(task: Task, madeThrough: ItemMadeThrough | undefined): TextWriter {
  if (task.ownerId !== null) return { kind: "member", memberId: task.ownerId, madeThrough };
  const connection = madeThrough?.changedThrough ?? madeThrough?.addedThrough;
  return { kind: "connection", name: connection?.name ?? "" };
}
