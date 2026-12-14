import { MemberNotFound } from "../domain/errors.ts";
import type { Members } from "../ports/members.ts";

/**
 * The members picked, each once, in the order picked. Throws `MemberNotFound` when one is removed,
 * unknown, or of another family.
 */
export function pickedMembers(
  memberIds: readonly string[],
  members: Pick<Members, "find">,
): string[] {
  const picked = [...new Set(memberIds)];
  if (picked.some((memberId) => members.find(memberId) === undefined)) throw new MemberNotFound();
  return picked;
}
