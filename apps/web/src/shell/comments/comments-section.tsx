import {
  COMMENT_BODY_MAX_LENGTH,
  parseCommentBody,
  problemTypes,
  serializeCommentBody,
  shownMemberColour,
  type Member,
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
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { memberName } from "../member-name.ts";

/** What the section reads of a comment, whatever it is on. */
export interface SectionComment {
  readonly id: string;
  readonly authorId: string;
  /** Plain text; a mention is the token `<@memberId>`. */
  readonly body: string;
  readonly createdAt: string;
}

/** Someone a comment may mention, by the name the list of candidates gives them. */
export interface CommentCandidate {
  readonly memberId: string;
  readonly displayName: string;
}

/** The comments' query, as React Query answers it. */
export interface CommentsQuery<C extends SectionComment> {
  readonly isError: boolean;
  readonly isSuccess: boolean;
  readonly data?: { readonly comments: readonly C[] } | undefined;
}

/** Adding a comment, its body serialized with its mentions' tokens. */
export interface AddCommentMutation {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  mutateAsync(body: string): Promise<unknown>;
}

/** Deleting a comment by its id. */
export interface DeleteCommentMutation {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  reset(): void;
  mutate(commentId: string, options?: { onSuccess?: () => void }): void;
}

/** Why sending a comment failed: its length, a mention of someone gone, or a common reason. */
function sendErrorText(error: unknown, t: TFunction<"common">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.validationFailed:
      return t("comments.errors.invalid", { max: COMMENT_BODY_MAX_LENGTH });
    case problemTypes.unknownMention:
      return t("comments.errors.unknownMention");
    default: {
      const key = commonErrorKey(error);
      return key === "errors.generic" ? t("comments.errors.sendFailed") : t(key);
    }
  }
}

/** Why deleting a comment failed: not the member's to delete, or a common reason. */
function deleteErrorText(error: unknown, t: TFunction<"common">): string {
  if (problemTypeOf(error) === problemTypes.forbidden) return t("comments.errors.forbidden");
  const key = commonErrorKey(error);
  return key === "errors.generic" ? t("comments.errors.deleteFailed") : t(key);
}

/**
 * When a comment was written, as short as it can be read: the time alone today, the day and time
 * this year, the whole date and time before.
 */
function useCommentTime(): (iso: string) => string {
  const { i18n } = useTranslation("common");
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
 * A record's comments, oldest first, and a box to write one with @mentions of the candidates
 * given, with Delete on those `mayDelete` allows, after a confirmation. A mention shows the
 * member's name now, marked removed once they left; one the family doesn't know shows as someone
 * no longer in it.
 */
export function CommentsSection<C extends SectionComment>({
  comments,
  addComment,
  deleteComment,
  candidates,
  mayDelete,
}: {
  readonly comments: CommentsQuery<C>;
  readonly addComment: AddCommentMutation;
  readonly deleteComment: DeleteCommentMutation;
  readonly candidates: readonly CommentCandidate[];
  readonly mayDelete: (comment: C) => boolean;
}) {
  const { t } = useTranslation("common");
  const headingId = useId();
  const members = useMembers();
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
        ...(author === undefined ? {} : { color: shownMemberColour(author) }),
        ...(author === undefined || author.avatarUrl === null
          ? {}
          : { avatarUrl: author.avatarUrl }),
      },
      time: timeOf(comment.createdAt),
      dateTime: comment.createdAt,
      segments: parseCommentBody(comment.body),
      canDelete: mayDelete(comment),
    };
  });

  const mentionCandidates: MentionCandidate[] = candidates.map((candidate) => {
    const member = byId.get(candidate.memberId);
    return {
      memberId: candidate.memberId,
      name: candidate.displayName,
      ...(member === undefined ? {} : { color: shownMemberColour(member) }),
      ...(member === undefined || member.avatarUrl === null ? {} : { avatarUrl: member.avatarUrl }),
    };
  });

  const close = () => {
    setConfirming(null);
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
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
            candidates={mentionCandidates}
            onSubmit={(segments) => addComment.mutateAsync(serializeCommentBody(segments))}
          />
        </div>
      </Card>
      <Dialog
        open={confirming !== null}
        tone="danger"
        title={t("comments.deleteTitle")}
        description={t("comments.deleteBody")}
        closeLabel={t("comments.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("comments.cancel")}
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
