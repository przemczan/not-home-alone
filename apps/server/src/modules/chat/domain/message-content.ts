import { InvalidChatInput, InvalidMessageContent } from "./errors.ts";
import type { MessageLink } from "./message.ts";
import { MESSAGE_TEXT_MAX_LENGTH } from "./message-text.ts";

/** How many files one message carries; the tests hold it to the contracts'. */
export const MESSAGE_FILES_MAX = 10;

/** What a new message carries: its text, which may be empty, its files in order and its link. */
export interface MessageContent {
  readonly text: string;
  readonly fileIds: readonly string[];
  readonly link: MessageLink | null;
}

/**
 * A new message's content (docs/chat/spec.md#files, #links): its text trimmed, up to 4,000
 * characters, up to 10 distinct files and one link, with at least one of the three.
 */
export function messageContent(
  text: string,
  fileIds: readonly string[],
  link: MessageLink | null,
): MessageContent {
  if (fileIds.length > MESSAGE_FILES_MAX) {
    throw new InvalidMessageContent(
      "too-many-files",
      `A message carries at most ${String(MESSAGE_FILES_MAX)} files.`,
    );
  }
  if (new Set(fileIds).size !== fileIds.length) {
    throw new InvalidMessageContent("duplicate-file", "A file is attached once.");
  }
  return { text: textOf(text, fileIds.length > 0 || link !== null), fileIds: [...fileIds], link };
}

/**
 * A message's text once edited: it may be cleared only on a message with files or a link, which
 * stay.
 */
export function editedText(text: string, hasFilesOrLink: boolean): string {
  return textOf(text, hasFilesOrLink);
}

function textOf(text: string, hasFilesOrLink: boolean): string {
  const trimmed = text.trim();
  if (trimmed.length === 0 && !hasFilesOrLink) {
    throw new InvalidMessageContent(
      "message-empty",
      "A message needs some text, a file or a link.",
    );
  }
  if (trimmed.length > MESSAGE_TEXT_MAX_LENGTH) {
    throw new InvalidChatInput(`A message is at most ${MESSAGE_TEXT_MAX_LENGTH} characters long.`);
  }
  return trimmed;
}
