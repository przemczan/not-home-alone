import { useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../Button/index.ts";
import {
  emptyMentionValue,
  mentionValueToSegments,
  MentionTextarea,
  type MentionCandidate,
  type MentionValue,
} from "../MentionTextarea/index.ts";
import type { MentionSegment } from "./mention-ranges.ts";

export type { MentionCandidate } from "../MentionTextarea/index.ts";

export interface MentionInputProps {
  /** The visible label of the textarea. */
  label: string;
  placeholder?: string;
  /** The send button's text, such as "Comment". */
  submitLabel: string;
  /** The most characters the textarea takes. */
  maxLength?: number;
  /** @defaultValue false */
  disabled?: boolean;
  /**
   * Shows the send button busy and keeps the text as it is while the caller saves it; the input
   * also does so on its own while `onSubmit`'s promise is pending.
   * @defaultValue false
   */
  submitting?: boolean;
  /** Error message under the textarea, as a Field shows it, such as why sending failed. */
  error?: string;
  /** The members who can be mentioned, in the order the list shows them. */
  candidates: readonly MentionCandidate[];
  /**
   * Called with the comment as segments when the send button or Ctrl/Cmd+Enter sends it. The input
   * clears when the promise resolves, and keeps the text when it rejects: show why in `error`.
   */
  onSubmit: (segments: MentionSegment[]) => Promise<unknown>;
  className?: string;
}

/**
 * A plain-text comment box with @mentions (decision 0014): a MentionTextarea (a Textarea with a
 * list of members under it, by the same WAI-ARIA combobox pattern as the Combobox) and a send
 * button. Typing `@` at the start or after a space, then letters, lists the members whose name has a word starting with them, whatever the
 * case and accents; the first is active. ArrowDown and ArrowUp move (wrapping), Enter, Tab or a
 * click chooses, Escape closes. With the list closed, Enter is a new line. Choosing puts `@Name `
 * in the text as a mention; an edit inside a mention's characters turns it back into plain text.
 * The send button or Ctrl/Cmd+Enter sends the comment as `MentionSegment`s.
 *
 * @example
 * <MentionInput
 *   label="Comment"
 *   submitLabel="Comment"
 *   maxLength={2000}
 *   candidates={members.map((m) => ({ memberId: m.id, name: m.displayName, color: m.color }))}
 *   onSubmit={(segments) => addComment(toCommentBody(segments))}
 * />
 */
export function MentionInput({
  label,
  placeholder,
  submitLabel,
  maxLength,
  disabled = false,
  submitting = false,
  error,
  candidates,
  onSubmit,
  className,
}: MentionInputProps) {
  const [value, setValue] = useState<MentionValue>(emptyMentionValue);
  const [pending, setPending] = useState(false);

  const busy = submitting || pending;
  const canSend = value.text.trim() !== "" && !disabled && !busy;

  const submit = async (segments: MentionSegment[]) => {
    try {
      await onSubmit(segments);
    } catch {
      // The caller shows why in `error`; the text stays for another try.
      setPending(false);
      return;
    }
    setValue(emptyMentionValue);
    setPending(false);
  };

  const send = () => {
    if (!canSend) return;
    setPending(true);
    void submit(mentionValueToSegments(value));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send();
    }
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <MentionTextarea
        label={label}
        {...(error === undefined ? {} : { error })}
        listLabel={label}
        value={value}
        onValueChange={setValue}
        candidates={candidates}
        rows={3}
        disabled={disabled}
        readOnly={busy}
        {...(placeholder === undefined ? {} : { placeholder })}
        {...(maxLength === undefined ? {} : { maxLength })}
        onKeyDown={handleKeyDown}
      />
      <div className="flex justify-end">
        <Button disabled={!canSend} loading={busy} onClick={send}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
