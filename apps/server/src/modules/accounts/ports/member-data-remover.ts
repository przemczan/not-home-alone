/**
 * What a removal did to the member's data outside accounts. Files on disk can't roll back with the
 * database, so they go only once the removal's transaction commits.
 */
export interface MemberDataRemoval {
  /** How many of the member's files were recorded for deletion. */
  readonly filesRemoved: number;
  /** Deletes the recorded files from disk and forgets the member; call once the removal commits. */
  afterCommit(): Promise<void>;
}

/**
 * Removes a member's data that the platform and the modules keep
 * (docs/modules/decisions/0012-removed-member-handler.md): every module's member-removed handler,
 * their permissions and their uploads.
 */
export interface MemberDataRemover {
  /**
   * Runs in the removal's open transaction, on the connection accounts' transactions run on, so a
   * failure rolls the whole removal back.
   */
  remove(familyId: string, memberId: string): MemberDataRemoval;
}
