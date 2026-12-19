/** Tells open screens of the changes to who sees whom, each viewer alone. */
export interface LocationChanges {
  /** The member now shows to the viewer, or what the viewer is shown of them changed. */
  memberShown(viewerId: string, memberId: string): void;
  /** The member no longer shows their position, or anything, to the viewer. */
  memberHidden(viewerId: string, memberId: string): void;
  /** The member's newest position changed, or went with their history, for these viewers alone. */
  positionChanged(viewerIds: Iterable<string>, memberId: string): void;
}
