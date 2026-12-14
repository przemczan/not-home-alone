/** One member's reaction to a message with one emoji; a member may give several emoji. */
export interface GivenReaction {
  readonly familyId: string;
  readonly conversationId: string;
  readonly messageId: string;
  readonly memberId: string;
  readonly emoji: string;
  readonly createdAt: Date;
}

/** One emoji given to a message, with who gave it, in the order they did. */
export interface MessageReaction {
  readonly emoji: string;
  readonly memberIds: readonly string[];
}

/**
 * A message's reactions, one per emoji, in the order each emoji was first given, and each one's
 * members in the order they gave it. Reactions given at the same time keep the order they come in.
 */
export function reactionsOf(
  given: readonly Pick<GivenReaction, "memberId" | "emoji" | "createdAt">[],
): MessageReaction[] {
  // `toSorted` is stable, so the order the rows come in breaks a tie.
  const inOrder = given.toSorted(
    (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
  );
  return [...Map.groupBy(inOrder, (reaction) => reaction.emoji)].map(([emoji, reactions]) => ({
    emoji,
    memberIds: reactions.map((reaction) => reaction.memberId),
  }));
}
