import { expiresSoonOrJustExpired, inListOrder } from "../domain/list-order.ts";
import type { MemberLocale } from "../ports/member-locale.ts";
import type { MemberTime } from "../ports/member-time.ts";
import type { Actor } from "./actor.ts";
import type { SeenDocuments, SeenListedDocument } from "./seen-documents.ts";

/** docs/documents/spec.md, Today card: how many documents it lists. */
const LISTED_MAX = 5;

export interface DocumentsExpiringSoon {
  /** The first ones, the earliest date first. */
  readonly documents: readonly SeenListedDocument[];
  /** How many there are in all. */
  readonly total: number;
}

/** What the Today card lists for the caller (docs/documents/decisions/0007-expires-soon-and-expired.md). */
export class ListDocumentsExpiringSoon {
  readonly #seen: SeenDocuments;
  readonly #locale: MemberLocale;
  readonly #time: MemberTime;

  constructor(dependencies: {
    readonly seen: SeenDocuments;
    readonly locale: MemberLocale;
    readonly time: MemberTime;
  }) {
    this.#seen = dependencies.seen;
    this.#locale = dependencies.locale;
    this.#time = dependencies.time;
  }

  execute(actor: Actor): DocumentsExpiringSoon {
    const today = this.#time.today(actor.memberId);
    const expiring = this.#seen
      .list(actor)
      .filter(({ expiresOn }) => expiresOn !== null && expiresSoonOrJustExpired(expiresOn, today));
    const inOrder = inListOrder(expiring, today, this.#locale.language(actor.memberId));
    return { documents: inOrder.slice(0, LISTED_MAX), total: inOrder.length };
  }
}
