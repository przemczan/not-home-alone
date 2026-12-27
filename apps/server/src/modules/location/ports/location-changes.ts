/**
 * Tells open screens of the changes to who sees whom, each viewer alone, and of the family's
 * places and map, which everyone with view hears of.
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
}
