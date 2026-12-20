import type { CheckInPlace } from "../domain/check-ins.ts";
import type { CheckInChatRefusal } from "../domain/errors.ts";

/** Who sends a check-in, as the family chat's permission reads them. */
export interface CheckInAuthor {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/** A check-in to post to the family chat, for everyone in it to read. */
export interface CheckInPost {
  readonly familyId: string;
  readonly author: CheckInAuthor;
  /** One of the app's fixed check-in texts, by its key, such as `home`. */
  readonly text: string;
  /** Named in the message, and linked when it is a family place; never the position itself. */
  readonly place: CheckInPlace;
}

/**
 * The family's shared conversation, through the platform's family posts, so location never names
 * the module that takes them.
 */
export interface CheckInChat {
  /** Why the author can't post to the family chat now, or undefined when they can. */
  refusal(author: CheckInAuthor): CheckInChatRefusal | undefined;
  /**
   * Posts the check-in in the author's words, inside the caller's open transaction; throws
   * `CheckInChatRefused` when `refusal` would answer one, or what the chat's own rules throw. What
   * it sends out waits for `afterCommit`, which the caller runs once its transaction commits.
   */
  post(post: CheckInPost): { readonly afterCommit: () => Promise<void> };
}
