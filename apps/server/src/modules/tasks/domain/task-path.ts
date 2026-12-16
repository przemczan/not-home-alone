/** The app's path of a task, which a notification of it and a link to it open. */
export function taskPath(taskId: string): string {
  return `/tasks/${encodeURIComponent(taskId)}`;
}
