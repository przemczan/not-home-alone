import { InvalidChatInput, InvalidMessageContent } from "./errors.ts";
import { MESSAGE_TEXT_MAX_LENGTH } from "./message-text.ts";

/** How many files one message carries; the tests hold it to the contracts'. */
export const MESSAGE_FILES_MAX = 10;

/** What a new message carries: its text, which may be empty, and its files in order. */
export interface MessageContent {
  readonly text: string;
  readonly fileIds: readonly string[];
}

/**
 * A new message's content (docs/chat/spec.md#files): its text trimmed, up to 4,000 characters, and
 * up to 10 distinct files, with at least one of the two.
 */
export function messageContent(text: string, fileIds: readonly string[]): MessageContent {
  if (fileIds.length > MESSAGE_FILES_MAX) {
    throw new InvalidMessageContent(
      "too-many-files",
      `A message carries at most ${String(MESSAGE_FILES_MAX)} files.`,
    );
  }
  if (new Set(fileIds).size !== fileIds.length) {
    throw new InvalidMessageContent("duplicate-file", "A file is attached once.");
  }
  return { text: textOf(text, fileIds.length > 0), fileIds: [...fileIds] };
}

/** A message's text once edited: it may be cleared only on a message with files, which stay. */
export function editedText(text: string, hasFiles: boolean): string {
  return textOf(text, hasFiles);
}

function textOf(text: string, hasFiles: boolean): string {
  const trimmed = text.trim();
  if (trimmed.length === 0 && !hasFiles) {
    throw new InvalidMessageContent("message-empty", "A message needs some text or a file.");
  }
  if (trimmed.length > MESSAGE_TEXT_MAX_LENGTH) {
    throw new InvalidChatInput(`A message is at most ${MESSAGE_TEXT_MAX_LENGTH} characters long.`);
  }
  return trimmed;
}
