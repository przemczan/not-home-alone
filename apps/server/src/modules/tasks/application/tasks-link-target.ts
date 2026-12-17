import type {
  LinkedItem,
  LinkTargetContext,
  ModuleLinkTarget,
} from "../../../platform/modules/index.ts";
import { maySee } from "../domain/task-permissions.ts";
import { taskPath } from "../domain/task-path.ts";
import type { Members } from "../ports/members.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import { actorOf } from "./actor.ts";

/**
 * How links to tasks resolve (docs/modules/decisions/0017-links-as-built.md): by the rule that
 * shows a task on its own screen, so a shared task answers every member and a private one its owner
 * alone. A done task still answers, as its screen still opens; a deleted one answers nothing.
 */
export class TasksLinkTarget implements ModuleLinkTarget {
  readonly #tasks: TaskRepository;
  readonly #members: Pick<Members, "permissionOf">;

  constructor(tasks: TaskRepository, members: Pick<Members, "permissionOf">) {
    this.#tasks = tasks;
    this.#members = members;
  }

  resolve({ familyId, member, itemId }: LinkTargetContext): LinkedItem | undefined {
    const task = this.#tasks.find(familyId, itemId);
    if (task === undefined || !maySee(actorOf({ familyId, ...member }, this.#members), task)) {
      return undefined;
    }
    return { title: task.title, path: taskPath(task.id) };
  }
}
