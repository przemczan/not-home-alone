/**
 * Tells every member's open screens that the family's member list changed, with the platform's
 * `members-changed` live event (docs/live-updates/spec.md#who-gets-an-event): someone joined, left
 * or was removed, or a member's name, avatar, colour, birthday, role, admin or state changed. Called
 * once the change committed. A server command in its own process has no screens to tell, so it
 * passes one that does nothing.
 */
export interface MembersChangedPublisher {
  membersChanged(familyId: string): void;
}
