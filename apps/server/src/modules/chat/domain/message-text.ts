import { InvalidChatInput } from "./errors.ts";

export const MESSAGE_TEXT_MAX_LENGTH = 4000;
export const ROOM_NAME_MAX_LENGTH = 80;

/** A message's text, trimmed: 1 to 4,000 characters. */
export function messageText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) throw new InvalidChatInput("A message needs some text.");
  if (trimmed.length > MESSAGE_TEXT_MAX_LENGTH) {
    throw new InvalidChatInput(`A message is at most ${MESSAGE_TEXT_MAX_LENGTH} characters long.`);
  }
  return trimmed;
}

/** A room's name, trimmed: 1 to 80 characters. */
export function roomName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new InvalidChatInput("A room needs a name.");
  if (trimmed.length > ROOM_NAME_MAX_LENGTH) {
    throw new InvalidChatInput(`A room's name is at most ${ROOM_NAME_MAX_LENGTH} characters long.`);
  }
  return trimmed;
}
