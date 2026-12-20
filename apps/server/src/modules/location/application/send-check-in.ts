import { nearLine, type CheckInPlace, type CheckInPosition } from "../domain/check-ins.ts";
import { CheckInChatRefused } from "../domain/errors.ts";
import { placeContaining } from "../domain/place-names.ts";
import type { CheckInAuthor, CheckInChat } from "../ports/check-in-chat.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Members } from "../ports/members.ts";
import type { NearNames } from "../ports/near-names.ts";
import type { PlaceList } from "../ports/place-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { allowedViewerIds, memberOf } from "./own-sharing.ts";

/** The check-in the phone sends. */
export interface CheckInRequest {
  /** One of the app's fixed check-in texts, by its key, such as `home`. */
  readonly text: string;
  readonly recipientIds: readonly string[];
  readonly position: CheckInPosition;
  readonly postToChat: boolean;
}

/** The sender, as the family chat's permission reads them too. */
export type CheckInSender = Actor & CheckInAuthor;

/**
 * Sends a check-in (docs/location/spec.md#features, docs/location/api.md › Check-ins): the
 * `check-in` notification to the members picked, with the position and its place name, and, when
 * asked, a message in the family chat. Both happen or neither: they are written in one
 * transaction, and only what can't be taken back, the pushes, leaves after it. Location stores
 * nothing of its own.
 */
export class SendCheckIn {
  readonly #members: Members;
  readonly #places: PlaceList;
  readonly #nearNames: NearNames;
  readonly #chat: CheckInChat;
  readonly #notifications: Pick<LocationNotifications, "checkIn">;
  readonly #transactions: TransactionRunner;

  constructor(dependencies: {
    readonly members: Members;
    readonly places: PlaceList;
    readonly nearNames: NearNames;
    readonly chat: CheckInChat;
    readonly notifications: Pick<LocationNotifications, "checkIn">;
    readonly transactions: TransactionRunner;
  }) {
    this.#members = dependencies.members;
    this.#places = dependencies.places;
    this.#nearNames = dependencies.nearNames;
    this.#chat = dependencies.chat;
    this.#notifications = dependencies.notifications;
    this.#transactions = dependencies.transactions;
  }

  /**
   * Throws `LocationMemberNotAllowed` for a recipient who is unknown, removed, without view or the
   * sender, and, with `postToChat`, `CheckInChatRefused` while the family chat is off or the sender
   * can't post in it; nothing is sent then.
   */
  async execute(sender: CheckInSender, request: CheckInRequest): Promise<void> {
    const member = memberOf(this.#members, sender);
    const recipientIds = allowedViewerIds(this.#members, member, request.recipientIds);
    if (request.postToChat) {
      const refusal = this.#chat.refusal(sender);
      if (refusal !== undefined) throw new CheckInChatRefused(refusal);
    }
    const place = await this.#placeOf(sender.familyId, request.position);
    const done = this.#transactions.run(() => {
      const posted = request.postToChat
        ? this.#chat.post({ familyId: sender.familyId, author: sender, text: request.text, place })
        : undefined;
      // Last: a notification throwing rolls the post back, and nothing after it can roll back
      // what it sent.
      const sent = this.#notifications.checkIn({
        senderId: member.memberId,
        senderName: member.displayName,
        text: request.text,
        position: request.position,
        place,
        recipientIds,
      });
      return { posted, sent };
    });
    await Promise.all([done.posted?.afterCommit(), done.sent]);
  }

  /** The family's place first; the map file is read only for a position outside them all. */
  async #placeOf(familyId: string, position: CheckInPosition): Promise<CheckInPlace> {
    const place = placeContaining(position, this.#places.list(familyId));
    if (place !== undefined) return { kind: "place", place };
    const near = await this.#nearNames.near(position);
    const line = near === undefined ? undefined : nearLine(near);
    return line === undefined ? { kind: "unnamed" } : { kind: "near", near: line };
  }
}
