/** A task's reminder, as tasks stores it: whom, when, and what its notification says. */
export interface TaskReminder {
  readonly memberId: string;
  /** An instant in UTC. */
  readonly moment: Date;
  readonly taskTitle: string;
  /** The task's due time, `HH:MM` on the family's wall clock, for a timed task; null for a date-only one. */
  readonly dueTime: string | null;
}

/** The stored reminders of tasks, written inside the caller's transaction so they roll back with it. */
export interface ReminderSchedule {
  /** Replaces every reminder of the task, whoever's, with these. */
  replace(taskId: string, reminders: readonly TaskReminder[]): void;
  /** Removes every reminder of the task. */
  remove(taskId: string): void;
}
