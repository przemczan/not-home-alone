import { Temporal } from "temporal-polyfill";
import { InvalidPoll, InvalidVote } from "./errors.ts";

/**
 * A message's poll (docs/chat/spec.md, Polls): its question is the message's text, and its options
 * never change once posted.
 */

// The limits; the tests hold them to the contracts'.
export const POLL_QUESTION_MAX_LENGTH = 120;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 10;
export const POLL_OPTION_MAX_LENGTH = 80;

/** What a poll's options are: text, days, or days with a time on the family's clock. */
export type PollKind = "text" | "days" | "days-with-times";

export interface PollOption {
  readonly id: string;
  /** Text, a day as `YYYY-MM-DD`, or a day with a time as `YYYY-MM-DDTHH:mm`, by the poll's kind. */
  readonly value: string;
  /** Who voted for it, in the order they did; a removed member's vote stays. */
  readonly memberIds: readonly string[];
}

export interface Poll {
  /** The message it is of. */
  readonly messageId: string;
  readonly kind: PollKind;
  /** Whether a member may choose several options; otherwise one. */
  readonly several: boolean;
  readonly options: readonly PollOption[];
  /** Who closed it and when; null while it takes votes. */
  readonly closed: { readonly by: string; readonly at: Date } | null;
}

/** A poll to post: its options' values, before any has an id or a vote. */
export interface NewPoll {
  readonly kind: PollKind;
  readonly several: boolean;
  readonly options: readonly string[];
}

/** A poll's question, trimmed: 1 to 120 characters, mentioning nobody. */
export function pollQuestion(text: string, mentionedIds: readonly string[]): string {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > POLL_QUESTION_MAX_LENGTH) {
    throw new InvalidPoll(
      "poll-question",
      `A poll's question is 1 to ${String(POLL_QUESTION_MAX_LENGTH)} characters long.`,
    );
  }
  if (mentionedIds.length > 0) {
    throw new InvalidPoll("poll-question", "A poll's question mentions nobody.");
  }
  return trimmed;
}

/**
 * The poll with its options as stored: 2 to 10 different ones, all of its kind, text trimmed and in
 * the order given, days in time order.
 */
export function newPoll({ kind, several, options }: NewPoll): NewPoll {
  if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) {
    throw new InvalidPoll(
      "poll-options",
      `A poll has ${String(POLL_OPTIONS_MIN)} to ${String(POLL_OPTIONS_MAX)} options.`,
    );
  }
  const values = options.map((option) => optionValue(kind, option));
  if (new Set(values.map((value) => value.toLowerCase())).size !== values.length) {
    throw new InvalidPoll("poll-option-twice", "A poll's options are all different.");
  }
  // Written as ISO 8601, days sort in time order as text.
  return { kind, several, options: kind === "text" ? values : values.toSorted() };
}

function optionValue(kind: PollKind, option: string): string {
  if (kind !== "text") {
    if (!isDay(option, kind)) {
      throw new InvalidPoll("poll-option", "An option isn't a real day of the poll's kind.");
    }
    return option;
  }
  const trimmed = option.trim();
  if (trimmed.length === 0 || trimmed.length > POLL_OPTION_MAX_LENGTH) {
    throw new InvalidPoll(
      "poll-option",
      `An option is 1 to ${String(POLL_OPTION_MAX_LENGTH)} characters long.`,
    );
  }
  return trimmed;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_WITH_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Whether the value is a day that exists, with a time or without, as the kind asks. */
function isDay(value: string, kind: "days" | "days-with-times"): boolean {
  if (!(kind === "days" ? DAY : DAY_WITH_TIME).test(value)) return false;
  try {
    Temporal.PlainDateTime.from(value);
    return true;
  } catch {
    return false;
  }
}

/** The options a vote chooses, each once: the poll's own, and at most one in a poll of one choice. */
export function chosenOptionIds(
  poll: Pick<Poll, "several" | "options">,
  optionIds: readonly string[],
): string[] {
  const chosen = [...new Set(optionIds)];
  if (chosen.some((id) => !poll.options.some((option) => option.id === id))) {
    throw new InvalidVote("poll-option-unknown", "An option chosen isn't one of this poll's.");
  }
  if (!poll.several && chosen.length > 1) {
    throw new InvalidVote("poll-one-choice", "This poll takes one choice a member.");
  }
  return chosen;
}
