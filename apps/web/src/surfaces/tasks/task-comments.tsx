import type { Task } from "@nothomealone/contracts";
import {
  useAddTaskComment,
  useDeleteTaskComment,
  useTaskAssignees,
  useTaskComments,
} from "../../api/tasks.ts";
import { CommentsSection, type CommentCandidate } from "../../shell/comments/comments-section.tsx";
import { mayDeleteComment, type TaskViewer } from "./task-rules.ts";

/**
 * The task's comments, oldest first, and a box to write one with @mentions of the members the task
 * can be given to, the writer aside; a private task, which only its owner sees, offers none.
 */
export function TaskComments({
  task,
  viewer,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
}) {
  const comments = useTaskComments(task.id);
  const assignees = useTaskAssignees();
  const addComment = useAddTaskComment(task.id);
  const deleteComment = useDeleteTaskComment(task.id);

  const candidates: readonly CommentCandidate[] = task.private
    ? []
    : (assignees.data?.assignees ?? []).filter((assignee) => assignee.memberId !== viewer.memberId);

  return (
    <CommentsSection
      comments={comments}
      addComment={addComment}
      deleteComment={deleteComment}
      candidates={candidates}
      mayDelete={(comment) => mayDeleteComment(viewer, comment)}
    />
  );
}
