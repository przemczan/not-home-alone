/**
 * Tells open screens of the changes to who sees whom, each viewer alone, and of the family's
 * places and map, which everyone with view hears of. Connections that may know who is home hear
 * who gets home or leaves, never a member.
 */
export interface LocationChanges {
  /** The member now shows to the viewer, or what the viewer is shown of them changed. */
  memberShown(viewerId: string, memberId: string): void;
  /** The member no longer shows their position, or anything, to the viewer. */
  memberHidden(viewerId: string, memberId: string): void;
  /** The member's newest position changed, or went with their history, for these viewers alone. */
  positionChanged(viewerIds: Iterable<string>, memberId: string): void;
  /** A place was added or changed. */
  placeChanged(placeId: string): void;
  /** A place was deleted, with everyone's alerts for it. */
  placeDeleted(placeId: string): void;
  /** The member's own reminders, or what makes them work, changed: for that member alone. */
  remindersChanged(ownerId: string): void;
  /** The map the apps draw changed: another source, or a new map file. */
  mapChanged(): void;
  /**
   * The member, who lets connections know when they are home, got home or left. `at`, here and
   * below, is the time of the position that tells it: too long after it, nobody hears it any more.
   */
  memberGotHome(memberId: string, at: Date): void;
  memberLeftHome(memberId: string, at: Date): void;
  /** The last one home left. `sharerIds` are all the members it tells of. */
  everyoneOut(sharerIds: readonly string[], at: Date): void;
  /** The member is the first one back. `sharerIds` are all the members it tells of. */
  someoneHome(memberId: string, sharerIds: readonly string[], at: Date): void;
}
