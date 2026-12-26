import type { AssistantAnswer } from "../modules/index.ts";
import { startOf } from "./cut-text.ts";

/** docs/integrations/assistants.md#actions, Short answers. */
export const ANSWER_MAX_ITEMS = 50;
export const ANSWER_MAX_LENGTH = 20_000;

/** Kept free for the names around the items or text, and for how to go on. */
const ROOM_AROUND = 200;

/**
 * The answer an assistant gets: from `startAt`, an item of `items` or a character of `text`, as
 * much as fits. A cut one says so and where to go on; it holds at least one item, so going on
 * always gets further.
 */
export function sizedAnswer(
  { fields = {}, items, text }: AssistantAnswer,
  startAt: number,
): Record<string, unknown> {
  const room = ANSWER_MAX_LENGTH - ROOM_AROUND - lengthOf(fields);
  if (items !== undefined) {
    const shown = fittingItems(items.slice(startAt, startAt + ANSWER_MAX_ITEMS), room);
    return { ...fields, items: shown, ...goingOn(startAt + shown.length, items.length) };
  }
  if (text !== undefined) {
    const shown = fittingText(text.slice(startAt), room);
    return { ...fields, text: shown, ...goingOn(startAt + shown.length, text.length) };
  }
  return { ...fields };
}

function goingOn(next: number, all: number): Record<string, unknown> {
  if (next >= all) return {};
  return { cut: `There is more. Call again with startAt ${String(next)}.`, nextStartAt: next };
}

function fittingItems(items: readonly object[], room: number): readonly object[] {
  let left = room;
  const end = items.findIndex((item, index) => {
    left -= lengthOf(item) + 1;
    return left < 0 && index > 0;
  });
  return end === -1 ? items : items.slice(0, end);
}

/** Written as JSON, a line break or a quote takes two characters, so the cut is found by halving. */
function fittingText(text: string, room: number): string {
  if (lengthOf(text) <= room) return text;
  let fits = 1;
  let tooLong = Math.min(text.length, room) + 1;
  while (tooLong - fits > 1) {
    const middle = Math.floor((fits + tooLong) / 2);
    if (lengthOf(text.slice(0, middle)) <= room) fits = middle;
    else tooLong = middle;
  }
  // A character of two halves is kept whole when it is all that fits.
  return startOf(text, fits) || text.slice(0, 2);
}

function lengthOf(value: unknown): number {
  return JSON.stringify(value).length;
}
