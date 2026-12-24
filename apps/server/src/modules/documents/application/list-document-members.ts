import type { Member, Members } from "../ports/members.ts";

/** The members who may be shown a document, those with view or edit on Documents, by display name. */
export class ListDocumentMembers {
  readonly #members: Members;

  constructor(members: Members) {
    this.#members = members;
  }

  execute(): Member[] {
    return this.#members
      .list()
      .filter(({ memberId }) => this.#members.permissionOfMember(memberId) !== "none")
      .toSorted(
        (a, b) =>
          a.displayName.localeCompare(b.displayName) ||
          (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0),
      );
  }
}
