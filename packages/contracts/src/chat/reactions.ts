/**
 * The fixed set of reactions that ships with the app, drawn by the device's emoji font, never by
 * images (docs/design-system/decisions/0009). Each one's `name` keys its translated name in
 * `chat.json` (`reactions.names.<name>`).
 */
export const reactionGroups = ["smileys", "hearts", "hands", "celebration", "everyday"] as const;
export type ReactionGroup = (typeof reactionGroups)[number];

export interface Reaction {
  readonly emoji: string;
  readonly name: string;
  readonly group: ReactionGroup;
}

/** Every reaction, by group, in the order the picker's fuller set shows them. */
export const reactions = [
  { emoji: "😂", name: "tears-of-joy", group: "smileys" },
  { emoji: "😮", name: "open-mouth", group: "smileys" },
  { emoji: "😢", name: "crying", group: "smileys" },
  { emoji: "😀", name: "grinning", group: "smileys" },
  { emoji: "😊", name: "smiling", group: "smileys" },
  { emoji: "😍", name: "heart-eyes", group: "smileys" },
  { emoji: "🥰", name: "smiling-with-hearts", group: "smileys" },
  { emoji: "😎", name: "sunglasses", group: "smileys" },
  { emoji: "🤔", name: "thinking", group: "smileys" },
  { emoji: "😅", name: "sweat-smile", group: "smileys" },
  { emoji: "🙃", name: "upside-down", group: "smileys" },
  { emoji: "😴", name: "sleeping", group: "smileys" },
  { emoji: "🤗", name: "hugging", group: "smileys" },
  { emoji: "😡", name: "angry", group: "smileys" },
  { emoji: "🥺", name: "pleading", group: "smileys" },
  { emoji: "❤️", name: "red-heart", group: "hearts" },
  { emoji: "🧡", name: "orange-heart", group: "hearts" },
  { emoji: "💛", name: "yellow-heart", group: "hearts" },
  { emoji: "💚", name: "green-heart", group: "hearts" },
  { emoji: "💙", name: "blue-heart", group: "hearts" },
  { emoji: "💜", name: "purple-heart", group: "hearts" },
  { emoji: "💔", name: "broken-heart", group: "hearts" },
  { emoji: "💕", name: "two-hearts", group: "hearts" },
  { emoji: "👍", name: "thumbs-up", group: "hands" },
  { emoji: "🙏", name: "folded-hands", group: "hands" },
  { emoji: "👎", name: "thumbs-down", group: "hands" },
  { emoji: "👏", name: "clapping", group: "hands" },
  { emoji: "🙌", name: "raised-hands", group: "hands" },
  { emoji: "👋", name: "waving", group: "hands" },
  { emoji: "💪", name: "flexed-biceps", group: "hands" },
  { emoji: "🤝", name: "handshake", group: "hands" },
  { emoji: "✌️", name: "victory", group: "hands" },
  { emoji: "👌", name: "ok-hand", group: "hands" },
  { emoji: "🎉", name: "party-popper", group: "celebration" },
  { emoji: "🎂", name: "birthday-cake", group: "celebration" },
  { emoji: "🎁", name: "gift", group: "celebration" },
  { emoji: "🥳", name: "partying-face", group: "celebration" },
  { emoji: "✨", name: "sparkles", group: "celebration" },
  { emoji: "🔥", name: "fire", group: "celebration" },
  { emoji: "⭐", name: "star", group: "celebration" },
  { emoji: "🏆", name: "trophy", group: "celebration" },
  { emoji: "✅", name: "check-mark", group: "everyday" },
  { emoji: "❌", name: "cross-mark", group: "everyday" },
  { emoji: "❓", name: "question-mark", group: "everyday" },
  { emoji: "👀", name: "eyes", group: "everyday" },
  { emoji: "💯", name: "hundred-points", group: "everyday" },
  { emoji: "☕", name: "coffee", group: "everyday" },
  { emoji: "🍕", name: "pizza", group: "everyday" },
  { emoji: "🏠", name: "house", group: "everyday" },
] as const satisfies readonly Reaction[];

/** The six quick reactions, offered first (docs/chat/spec.md#messages). */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

/** Every emoji a member may react with; the server refuses any other. */
export const REACTION_EMOJI: readonly string[] = reactions.map((reaction) => reaction.emoji);

const reactionsByEmoji: ReadonlyMap<string, Reaction> = new Map(
  reactions.map((reaction) => [reaction.emoji, reaction]),
);

/** Whether the emoji is one of the fixed set. */
export function isReactionEmoji(emoji: string): boolean {
  return reactionsByEmoji.has(emoji);
}

/** The reaction of the emoji, or undefined for one outside the set. */
export function reactionOf(emoji: string): Reaction | undefined {
  return reactionsByEmoji.get(emoji);
}
