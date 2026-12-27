import type {
  FoundItem,
  ItemsMadeThrough,
  ModuleSearch,
  SearchContext,
} from "../../../platform/modules/index.ts";
import { normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import { taskPath } from "../domain/task-path.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import { writerOf } from "./task-writer.ts";

/** Tasks in the search across modules: shared ones and the member's own private ones, done or not. */
export class TasksSearch implements ModuleSearch {
  readonly #tasks: TaskRepository;
  readonly #madeThrough: Pick<ItemsMadeThrough, "of">;

  constructor(tasks: TaskRepository, madeThrough: Pick<ItemsMadeThrough, "of">) {
    this.#tasks = tasks;
    this.#madeThrough = madeThrough;
  }

  find({ familyId, member, query, limit }: SearchContext): readonly FoundItem[] {
    const words = wordsOf(normalisedName(query));
    const found = this.#tasks.holding(familyId, member.memberId, words, limit);
    const madeThrough = this.#madeThrough.of(found.map(({ id }) => id));
    return found.map((task) => ({
      kind: "task",
      itemId: task.id,
      title: task.title,
      path: taskPath(task.id),
      text: task.description,
      writer: writerOf(task, madeThrough.get(task.id)),
    }));
  }
}
