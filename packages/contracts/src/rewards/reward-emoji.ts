/**
 * The fixed set of emoji a reward can have, drawn by the device's emoji font, never by images
 * (docs/design-system/decisions/0009). Each one's `name` keys its translated name in `rewards.json`
 * (`emoji.names.<name>`). The mobile app holds the same set in `RewardEmoji.kt`.
 */
export const rewardEmoji = [
  { emoji: "🍦", name: "ice-cream" },
  { emoji: "🍕", name: "pizza" },
  { emoji: "🍩", name: "doughnut" },
  { emoji: "🍭", name: "lollipop" },
  { emoji: "🍿", name: "popcorn" },
  { emoji: "🎬", name: "film" },
  { emoji: "📺", name: "television" },
  { emoji: "🎮", name: "video-game" },
  { emoji: "📱", name: "phone" },
  { emoji: "🎲", name: "board-game" },
  { emoji: "🧩", name: "puzzle" },
  { emoji: "🧸", name: "toy" },
  { emoji: "📚", name: "books" },
  { emoji: "🎨", name: "art" },
  { emoji: "⚽", name: "football" },
  { emoji: "🚲", name: "bicycle" },
  { emoji: "🏊", name: "swimming" },
  { emoji: "🎢", name: "roller-coaster" },
  { emoji: "🦁", name: "zoo" },
  { emoji: "⛺", name: "camping" },
  { emoji: "🌙", name: "late-evening" },
  { emoji: "🛌", name: "sleepover" },
  { emoji: "👕", name: "clothes" },
  { emoji: "💰", name: "money" },
] as const satisfies readonly { readonly emoji: string; readonly name: string }[];

export type RewardEmojiName = (typeof rewardEmoji)[number]["name"];

const emojiOfSet: ReadonlySet<string> = new Set(rewardEmoji.map(({ emoji }) => emoji));

/** Whether the emoji is one of the fixed set. */
export function isRewardEmoji(emoji: string): boolean {
  return emojiOfSet.has(emoji);
}
