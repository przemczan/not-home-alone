import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { NotificationTextRenderer } from "../../../../platform/notifications/notification-text.ts";
import {
  FamilyPostRefused,
  type ModuleFamilyPosts,
  type ModuleMembers,
} from "../../../../platform/modules/index.ts";
import type { CheckInPlace } from "../../domain/check-ins.ts";
import { CheckInChatRefused, type CheckInChatRefusal } from "../../domain/errors.ts";
import type { CheckInAuthor, CheckInChat, CheckInPost } from "../../ports/check-in-chat.ts";

/** The language a text falls back to for a key missing in the author's. */
const FALLBACK_LANGUAGE: Language = "en";

/**
 * Posts check-ins through the platform's family posts, in the author's language, as the message
 * is theirs: "I'm home · At Home", linked to the family place when they are at one. The position
 * itself never goes in it.
 */
export class PlatformCheckInChat implements CheckInChat {
  readonly #familyPosts: ModuleFamilyPosts;
  readonly #members: Pick<ModuleMembers, "find">;
  readonly #texts = new NotificationTextRenderer(FALLBACK_LANGUAGE);

  constructor(familyPosts: ModuleFamilyPosts, members: Pick<ModuleMembers, "find">) {
    this.#familyPosts = familyPosts;
    this.#members = members;
  }

  refusal(author: CheckInAuthor): CheckInChatRefusal | undefined {
    return this.#familyPosts.refusal(author);
  }

  post(post: CheckInPost): { readonly afterCommit: () => Promise<void> } {
    const language = this.#members.find(post.author.memberId)?.language ?? FALLBACK_LANGUAGE;
    try {
      return this.#familyPosts.post({
        familyId: post.familyId,
        author: post.author,
        postedByModule: LOCATION_MODULE_KEY,
        text: this.#textOf(post, language),
        ...(post.place.kind === "place"
          ? { link: { module: LOCATION_MODULE_KEY, itemId: post.place.place.id } }
          : {}),
      });
    } catch (error) {
      // The chat was switched off, or the author's permission changed, since it was checked.
      if (error instanceof FamilyPostRefused) throw new CheckInChatRefused(error.refusal);
      throw error;
    }
  }

  #textOf(post: CheckInPost, language: Language): string {
    const text = this.#location(language, `checkIn.texts.${post.text}`);
    const place = this.#placeText(post.place, language);
    return place === undefined
      ? text
      : this.#location(language, "checkIn.chatPost", { text, place });
  }

  #placeText(place: CheckInPlace, language: Language): string | undefined {
    if (place.kind === "place") {
      return this.#location(language, "states.atPlace", { place: place.place.name });
    }
    if (place.kind === "near") return this.#location(language, "states.near", { near: place.near });
    return undefined;
  }

  #location(language: Language, key: string, params: Record<string, string> = {}): string {
    return this.#texts.text(LOCATION_MODULE_KEY, key, language, params);
  }
}
