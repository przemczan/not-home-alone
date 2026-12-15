import { CHECKLIST_MAX_INDENT } from "@nothomealone/contracts";
import type { KeyboardEvent } from "react";

export interface ChecklistKeysOptions {
  /** The item's text as shown: Backspace deletes the item only once it is empty. */
  readonly text: string;
  readonly indent: number;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  /** Enter: a new item under this one, at its indent. */
  readonly onAddBelow: () => void;
  readonly onIndent: () => void;
  readonly onOutdent: () => void;
  /** Backspace in the emptied item. */
  readonly onDeleteEmpty: () => void;
  /** Alt+↑. */
  readonly onMoveUp: () => void;
  /** Alt+↓. */
  readonly onMoveDown: () => void;
}

export interface ChecklistKeys {
  /** For the item's text input. */
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly canIndent: boolean;
  readonly canOutdent: boolean;
}

/**
 * The keys of a checklist item's text, the same in a saved checklist and a draft: Enter adds an
 * item below, Tab and Shift+Tab indent and outdent, Backspace deletes the emptied item, and Alt+↑
 * and Alt+↓ move it. What each does is the caller's: a request, or a change to the draft.
 */
export function useChecklistKeys({
  text,
  indent,
  canMoveUp,
  canMoveDown,
  onAddBelow,
  onIndent,
  onOutdent,
  onDeleteEmpty,
  onMoveUp,
  onMoveDown,
}: ChecklistKeysOptions): ChecklistKeys {
  const canIndent = indent < CHECKLIST_MAX_INDENT;
  const canOutdent = indent > 0;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onAddBelow();
    } else if (event.key === "Tab" && (event.shiftKey ? canOutdent : canIndent)) {
      // At the edge, Tab moves the focus on as it always does.
      event.preventDefault();
      if (event.shiftKey) onOutdent();
      else onIndent();
    } else if (event.key === "Backspace" && text === "") {
      event.preventDefault();
      onDeleteEmpty();
    } else if (event.altKey && event.key === "ArrowUp" && canMoveUp) {
      event.preventDefault();
      onMoveUp();
    } else if (event.altKey && event.key === "ArrowDown" && canMoveDown) {
      event.preventDefault();
      onMoveDown();
    }
  }

  return { onKeyDown, canIndent, canOutdent };
}
