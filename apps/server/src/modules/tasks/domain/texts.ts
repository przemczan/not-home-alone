import { InvalidTaskText } from "./errors.ts";

/**
 * docs/tasks/decisions/0009-tasks-core-as-built.md. The contracts hold the same numbers for the
 * API's validation; the domain keeps its own, as it imports nothing from the contracts.
 */
export const TITLE_MAX_LENGTH = 120;
export const DESCRIPTION_MAX_LENGTH = 2000;
export const STEP_MAX_LENGTH = 200;
export const MAX_STEPS = 50;

/** A task's title as stored: trimmed, 1–120 characters. */
export function normalizeTitle(input: string): string {
  return normalizeText(input, 1, TITLE_MAX_LENGTH, "A task's title");
}

/** A task's description as stored: trimmed, at most 2000 characters, empty for none. */
export function normalizeDescription(input: string): string {
  return normalizeText(input, 0, DESCRIPTION_MAX_LENGTH, "A task's description");
}

/** A checklist step's text as stored: trimmed, 1–200 characters. */
export function normalizeStepText(input: string): string {
  return normalizeText(input, 1, STEP_MAX_LENGTH, "A checklist step");
}

/** Refuses a checklist of more than 50 steps. */
export function checkStepCount(count: number): void {
  if (count > MAX_STEPS) {
    throw new InvalidTaskText(`A checklist has at most ${String(MAX_STEPS)} steps.`);
  }
}

function normalizeText(input: string, minLength: number, maxLength: number, what: string): string {
  const text = input.trim();
  if (text.length < minLength || text.length > maxLength) {
    throw new InvalidTaskText(`${what} has ${String(minLength)}–${String(maxLength)} characters.`);
  }
  return text;
}
