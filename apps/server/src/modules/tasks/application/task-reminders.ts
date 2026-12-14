import { reminderMoment } from "../domain/reminder-moment.ts";
import type { Task } from "../domain/task.ts";
import type { TaskReminderSetting } from "../domain/task-reminder-setting.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { ReminderSchedule, TaskReminder } from "../ports/reminder-schedule.ts";
import type { ReminderSettingRepository } from "../ports/reminder-setting-repository.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { TimeZones } from "../ports/time-zones.ts";

export interface TaskRemindersDependencies {
  readonly tasks: TaskRepository;
  readonly settings: ReminderSettingRepository;
  readonly schedule: ReminderSchedule;
  readonly timeZones: TimeZones;
  readonly members: Pick<Members, "find">;
  readonly clock: Clock;
}

/** What a task's reminder is worked out with, besides the task: its assignee's setting and zones. */
interface ReminderBasis {
  readonly setting: TaskReminderSetting;
  readonly memberZone: string;
  readonly familyZone: string;
  readonly now: Date;
}

/**
 * Keeps each task's stored reminder in step with the task, its assignee's setting and their time
 * zone (docs/tasks/decisions/0012-reminders-as-built.md). Every call runs inside the caller's
 * transaction, so the reminder rolls back with the change it follows. Tasks declares no
 * `nextReminders`: each recurring copy is a task of its own, synced when it is made.
 */
export class TaskReminders {
  readonly #dependencies: TaskRemindersDependencies;

  constructor(dependencies: TaskRemindersDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Replaces the task's reminders, whoever's, with its assignee's one, or none: an "anyone" task,
   * one given to a removed member, one not open or with no due date, or a moment past.
   */
  syncTask(task: Task): void {
    const { schedule, members } = this.#dependencies;
    const assigneeId = task.assigneeId;
    if (assigneeId === null || members.find(assigneeId) === undefined) {
      schedule.replace(task.id, []);
      return;
    }
    this.#replace(task, this.#basisFor(task.familyId, assigneeId));
  }

  /** Removes every reminder of the task, such as when it is deleted. */
  removeTask(taskId: string): void {
    this.#dependencies.schedule.remove(taskId);
  }

  /**
   * Re-times the reminders of every open task with a due date given to the members, such as once
   * their setting or time zone changed.
   */
  syncMembers(familyId: string, memberIds: readonly string[]): void {
    const { tasks } = this.#dependencies;
    for (const memberId of memberIds) {
      const basis = this.#basisFor(familyId, memberId);
      for (const task of tasks.openDatedGivenTo(familyId, memberId)) this.#replace(task, basis);
    }
  }

  #basisFor(familyId: string, memberId: string): ReminderBasis {
    const { settings, timeZones, clock } = this.#dependencies;
    return {
      setting: settings.find(familyId, memberId),
      memberZone: timeZones.ofMember(memberId),
      familyZone: timeZones.family(),
      now: clock.now(),
    };
  }

  #replace(task: Task, basis: ReminderBasis): void {
    const moment = reminderMoment(
      task,
      basis.setting,
      basis.memberZone,
      basis.familyZone,
      basis.now,
    );
    const reminders: TaskReminder[] =
      moment === null || task.assigneeId === null
        ? []
        : [{ memberId: task.assigneeId, moment, taskTitle: task.title, dueTime: task.dueTime }];
    this.#dependencies.schedule.replace(task.id, reminders);
  }
}
