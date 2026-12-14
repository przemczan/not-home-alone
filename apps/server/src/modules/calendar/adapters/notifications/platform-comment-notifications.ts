import { CALENDAR_MODULE_KEY } from "@nothomealone/contracts";
import type { ModuleMembers, ModulePlatform } from "../../../../platform/modules/index.ts";
import type { EventComment } from "../../domain/comment.ts";
import type { CommentNotifications } from "../../ports/comment-notifications.ts";

/** The notification type's name, `calendar.mentioned` in full, as calendar.module.ts declares it. */
export const MENTIONED = "mentioned";

/**
 * Sends the calendar's `mentioned` notification through the platform's notifications port. Its
 * item is the comment's id, so deleting the comment takes it back; it carries the author's name
 * and the event's title, never the comment's text.
 */
export class PlatformCommentNotifications implements CommentNotifications {
  readonly #notifications: ModulePlatform["notifications"];
  readonly #members: Pick<ModuleMembers, "find">;

  constructor(
    notifications: ModulePlatform["notifications"],
    members: Pick<ModuleMembers, "find">,
  ) {
    this.#notifications = notifications;
    this.#members = members;
  }

  async mentioned(
    comment: Pick<EventComment, "id" | "authorId">,
    eventTitle: string,
    link: string,
    memberIds: readonly string[],
  ): Promise<void> {
    if (memberIds.length === 0) return;
    await this.#notifications.notify({
      type: `${CALENDAR_MODULE_KEY}.${MENTIONED}`,
      recipients: { kind: "members", memberIds: [...memberIds] },
      itemId: comment.id,
      params: {
        authorName: this.#members.find(comment.authorId)?.displayName ?? "",
        eventTitle,
      },
      link,
    });
  }

  commentsDeleted(commentIds: readonly string[]): void {
    for (const commentId of commentIds) {
      this.#notifications.withdraw({ moduleKey: CALENDAR_MODULE_KEY, itemId: commentId });
    }
  }
}
