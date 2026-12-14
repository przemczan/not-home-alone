import type { EventComment } from "../domain/comment.ts";

/**
 * The notifications of comments' mentions, sent and taken back. Called after the change has
 * committed; the application decides who gets one, the adapter only sends it.
 */
export interface CommentNotifications {
  /**
   * Tells each of `memberIds` that the comment's author mentioned them on the event, opening
   * `link`. The texts never hold the comment's body. A failing channel is never the caller's.
   */
  mentioned(
    comment: Pick<EventComment, "id" | "authorId">,
    eventTitle: string,
    link: string,
    memberIds: readonly string[],
  ): Promise<void>;
  /** Takes back every notification of these comments' mentions, once they are deleted. */
  commentsDeleted(commentIds: readonly string[]): void;
}
