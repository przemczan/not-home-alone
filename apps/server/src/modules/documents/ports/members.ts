import type { DocumentReader } from "../domain/access.ts";

/** The family's members and their permission on Documents, which the platform's members port answers. */
export interface Members {
  /** Whether the member is still of the family; false for a removed or unknown one. */
  has(memberId: string): boolean;
  /** Every member of the family who isn't removed, by their ids. */
  ids(): readonly string[];
  /** The caller's permission on Documents now. */
  permissionOf(member: Omit<DocumentReader, "permission">): DocumentReader["permission"];
  /** Another member's permission on Documents now; none for a removed or unknown one. */
  permissionOfMember(memberId: string): DocumentReader["permission"];
}
