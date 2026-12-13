import {
  COMMENT_BODY_MAX_LENGTH,
  parseCommentBody,
  problemTypes,
  serializeCommentBody,
  type Member,
  type Task,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  CommentList,
  Dialog,
  MentionInput,
  type CommentListItem,
  type MentionCandidate,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import {
  useAddTaskComment,
  useDeleteTaskComment,
  useTaskAssignees,
  useTaskComments,
} from "../../api/tasks.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { mayDeleteComment, type TaskViewer } from "./task-rules.ts";

/** Why sending a comment failed: its length, a mention of someone gone, or a common reason. */
function sendErrorText(error: unknown, t: TFunction<"tasks">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.validationFailed:
      return t("comments.errors.invalid", { max: COMMENT_BODY_MAX_LENGTH });
    case problemTypes.unknownMention:
      return t("comments.errors.unknownMention");
    default: {
      const key = commonErrorKey(error);
      return key === "errors.generic" ? t("comments.errors.sendFailed") : t(key, { ns: "common" });
    }
  }
}

/** Why deleting a comment failed: not the member's to delete, or a common reason. */
function deleteErrorText(error: unknown, t: TFunction<"tasks">): string {
  if (problemTypeOf(error) === problemTypes.forbidden) return t("comments.errors.forbidden");
  const key = commonErrorKey(error);
  return key === "errors.generic" ? t("comments.errors.deleteFailed") : t(key, { ns: "common" });
}

/**
 * When a comment was written, as short as it can be read: the time alone today, the day and time
 * this year, the whole date and time before.
 */
function useCommentTime(): (iso: string) => string {
  const { i18n } = useTranslation("tasks");
  const language = i18n.language;
  return (iso) => {
    const at = new Date(iso);
    const now = new Date();
    const options: Intl.DateTimeFormatOptions =
      at.toDateString() === now.toDateString()
        ? { timeStyle: "short" }
        : at.getFullYear() === now.getFullYear()
          ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
          : { dateStyle: "medium", timeStyle: "short" };
    return new Intl.DateTimeFormat(language, options).format(at);
  };
}

/**
 * The task's comments, oldest first, and a box to write one with @mentions of the members the task
 * can be given to, the writer aside; a private task, which only its owner sees, offers none. A
 * mention shows the member's name now, marked removed once they left; one the family doesn't know
 * shows as someone no longer in it.
 */
export function TaskComments({
  task,
  viewer,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
}) {
  const { t } = useTranslation("tasks");
  const headingId = useId();
  const comments = useTaskComments(task.id);
  const members = useMembers();
  const assignees = useTaskAssignees();
  const addComment = useAddTaskComment(task.id);
  const deleteComment = useDeleteTaskComment(task.id);
  const [confirming, setConfirming] = useState<string | null>(null);

  const byId = new Map<string, Member>(
    (members.data?.members ?? []).map((member) => [member.id, member]),
  );
  const nameOf = (memberId: string): string | undefined => {
    const member = byId.get(memberId);
    return member === undefined ? undefined : memberName(member, t);
  };
  const timeOf = useCommentTime();

  const items: CommentListItem[] = (comments.data?.comments ?? []).map((comment) => {
    const author = byId.get(comment.authorId);
    return {
      id: comment.id,
      author: {
        name: author === undefined ? t("comments.unknownMember") : memberName(author, t),
        ...(author === undefined ? {} : { color: author.colour }),
        ...(author === undefined || author.avatarUrl === null
          ? {}
          : { avatarUrl: author.avatarUrl }),
      },
      time: timeOf(comment.createdAt),
      dateTime: comment.createdAt,
      segments: parseCommentBody(comment.body),
      canDelete: mayDeleteComment(viewer, comment),
    };
  });

  const candidates: MentionCandidate[] = task.private
    ? []
    : (assignees.data?.assignees ?? [])
        .filter((assignee) => assignee.memberId !== viewer.memberId)
        .map((assignee) => {
          const member = byId.get(assignee.memberId);
          return {
            memberId: assignee.memberId,
            name: assignee.displayName,
            ...(member === undefined ? {} : { color: member.colour }),
            ...(member === undefined || member.avatarUrl === null
              ? {}
              : { avatarUrl: member.avatarUrl }),
          };
        });

  const close = () => {
    setConfirming(null);
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {t("comments.title")}
      </h2>
      <Card>
        <div className="flex flex-col gap-6">
          {comments.isError ? (
            <Alert tone="danger">{t("comments.loadFailed")}</Alert>
          ) : comments.isSuccess && members.isSuccess ? (
            <CommentList
              items={items}
              resolveMention={nameOf}
              unknownMentionLabel={t("comments.unknownMember")}
              onDelete={(id) => {
                deleteComment.reset();
                setConfirming(id);
              }}
              deleteLabel={t("comments.delete")}
              emptyText={t("comments.empty")}
            />
          ) : null}
          <MentionInput
            label={t("comments.inputLabel")}
            placeholder={t("comments.placeholder")}
            submitLabel={t("comments.send")}
            maxLength={COMMENT_BODY_MAX_LENGTH}
            submitting={addComment.isPending}
            {...(addComment.isError ? { error: sendErrorText(addComment.error, t) } : {})}
            candidates={candidates}
            onSubmit={(segments) => addComment.mutateAsync(serializeCommentBody(segments))}
          />
        </div>
      </Card>
      <Dialog
        open={confirming !== null}
        tone="danger"
        title={t("comments.deleteTitle")}
        description={t("comments.deleteBody")}
        closeLabel={t("task.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("task.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={deleteComment.isPending}
              onClick={() => {
                if (confirming === null) return;
                deleteComment.mutate(confirming, { onSuccess: close });
              }}
            >
              {t("comments.deleteConfirm")}
            </Button>
          </>
        }
      >
        {deleteComment.isError ? (
          <Alert tone="danger">{deleteErrorText(deleteComment.error, t)}</Alert>
        ) : null}
      </Dialog>
    </section>
  );
}
