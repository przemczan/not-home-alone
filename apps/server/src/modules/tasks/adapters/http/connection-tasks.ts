import type { ModuleConnectionTasks } from "../../../../platform/modules/index.ts";
import type { AddConnectionTask } from "../../application/add-connection-task.ts";
import type { Task } from "../../domain/task.ts";
import { problemOf } from "./problems.ts";

/** Takes connections' tasks from the platform's route, answering tasks' errors as its problems. */
export function connectionTasks(addTask: AddConnectionTask): ModuleConnectionTasks {
  return {
    add: ({ familyId, connection, details }) => {
      const task = added(() => addTask.add({ ...connection, familyId }, details));
      return {
        taskId: task.id,
        afterCommit: () => addTask.announce(task, connection.name),
      };
    },
  };
}

function added(add: () => Task): Task {
  try {
    return add();
  } catch (error) {
    throw problemOf(error);
  }
}
