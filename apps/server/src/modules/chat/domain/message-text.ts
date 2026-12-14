import { InvalidChatInput } from "./errors.ts";

export const MESSAGE_TEXT_MAX_LENGTH = 4000;
export const ROOM_NAME_MAX_LENGTH = 80;

/** A room's name, trimmed: 1 to 80 characters. */
export function roomName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new InvalidChatInput("A room needs a name.");
  if (trimmed.length > ROOM_NAME_MAX_LENGTH) {
    throw new InvalidChatInput(`A room's name is at most ${ROOM_NAME_MAX_LENGTH} characters long.`);
  }
  return trimmed;
}
