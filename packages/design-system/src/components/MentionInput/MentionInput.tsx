import { cva } from "class-variance-authority";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Avatar, type MemberColour } from "../Avatar/index.ts";
import { Button } from "../Button/index.ts";
import { Field } from "../Field/index.ts";
import { Textarea } from "../Textarea/index.ts";
import {
  applyEdit,
  diffEdit,
  findMentionQuery,
  insertMention,
  matchesMentionQuery,
  serialiseMentions,
  type MentionRange,
  type MentionSegment,
} from "./mention-ranges.ts";

/** Under the textarea, as wide as it, as the Combobox's list. */
const listboxClasses = [
  "absolute top-full right-0 left-0 z-dropdown m-0 mt-1 max-h-64 list-none overflow-y-auto",
  "rounded-card border border-solid border-border bg-surface-raised p-1 text-fg-1 shadow-floating",
];

const optionVariants = cva(
  "flex h-control-md cursor-pointer items-center gap-2 rounded-badge px-2.5 type-body-sm text-fg-1 hover:bg-control-hover",
  {
    variants: {
      active: {
        true: "bg-control-hover",
        false: "",
      },
    },
  },
);

/** A member who can be mentioned. */
export interface MentionCandidate {
  memberId: string;
  /** The member's display name: what the list shows and what `@Name` puts in the text. */
  name: string;
  /** The member's colour, for their avatar in the list. */
  color?: MemberColour;
  /** Their photo, for their avatar in the list. */
  avatarUrl?: string;
}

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
 * A plain-text comment box with @mentions (decision 0014): a Textarea with a list of members under
 * it, by the same WAI-ARIA combobox pattern as the Combobox. Typing `@` at the start or after a
 * space, then letters, lists the members whose name has a word starting with them, whatever the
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
  const listboxId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [ranges, setRanges] = useState<readonly MentionRange[]>([]);
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pending, setPending] = useState(false);
  // Where to put the caret once the text a choice made is on the page.
  const pendingCaret = useRef<number | null>(null);

  const busy = submitting || pending;
  const query = findMentionQuery(text, caret, ranges);
  const matches =
    query === null
      ? []
      : candidates.filter((candidate) => matchesMentionQuery(candidate.name, query.query));
  const expanded = open && !disabled && matches.length > 0;
  const optionId = (index: number): string => `${listboxId}-option-${String(index)}`;
  const canSend = text.trim() !== "" && !disabled && !busy;

  // Other matches make the active position meaningless; the first of the new ones is active.
  const matchIds = matches.map((candidate) => candidate.memberId).join("\n");
  const [shownIds, setShownIds] = useState(matchIds);
  if (shownIds !== matchIds) {
    setShownIds(matchIds);
    setActiveIndex(0);
  }

  // After every render, as the text a choice made is then on the page; nothing to do otherwise.
  useLayoutEffect(() => {
    const position = pendingCaret.current;
    if (position === null) return;
    pendingCaret.current = null;
    textareaRef.current?.setSelectionRange(position, position);
  });

  useEffect(() => {
    if (!expanded) return;
    const active = document.getElementById(`${listboxId}-option-${String(activeIndex)}`);
    // jsdom has no scrollIntoView.
    if (typeof active?.scrollIntoView === "function") active.scrollIntoView({ block: "nearest" });
  }, [activeIndex, expanded, listboxId]);

  const close = () => {
    setOpen(false);
  };

  const choose = (candidate: MentionCandidate) => {
    if (query === null) return;
    const next = insertMention(text, ranges, query, candidate);
    pendingCaret.current = next.caret;
    setText(next.text);
    setRanges(next.ranges);
    setCaret(next.caret);
    close();
  };

  const submit = async (segments: MentionSegment[]) => {
    try {
      await onSubmit(segments);
    } catch {
      // The caller shows why in `error`; the text stays for another try.
      setPending(false);
      return;
    }
    setText("");
    setRanges([]);
    setCaret(0);
    setPending(false);
  };

  const send = () => {
    if (!canSend) return;
    setPending(true);
    void submit(serialiseMentions(text, ranges));
  };

  const move = (step: 1 | -1) => {
    setActiveIndex((current) => (current + step + matches.length) % matches.length);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send();
      return;
    }
    if (!expanded) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        move(event.key === "ArrowDown" ? 1 : -1);
        break;
      case "Enter":
      case "Tab": {
        const active = matches[activeIndex];
        if (active === undefined) return;
        // Choosing a member, not a new line or leaving the field.
        event.preventDefault();
        choose(active);
        break;
      }
      case "Escape":
        // Closes the list only, not a dialog or drawer the field sits in.
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      default:
    }
  };

  /** Keeps the caret, which decides the `@` being typed, in step as it moves. */
  const trackCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>) => {
    setCaret(event.currentTarget.selectionEnd);
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Field label={label} error={error}>
        <div className="relative">
          <Textarea
            ref={textareaRef}
            value={text}
            rows={3}
            disabled={disabled}
            readOnly={busy}
            {...(placeholder === undefined ? {} : { placeholder })}
            {...(maxLength === undefined ? {} : { maxLength })}
            // A textarea that controls a listbox: the ARIA combobox role, which no native element has.
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={listboxId}
            aria-activedescendant={expanded ? optionId(activeIndex) : undefined}
            onChange={(event) => {
              const after = event.target.value;
              const position = event.target.selectionEnd;
              setRanges(applyEdit(ranges, diffEdit(text, after, position)));
              setText(after);
              setCaret(position);
              setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            onKeyUp={trackCaret}
            onClick={trackCaret}
            onSelect={trackCaret}
            onBlur={close}
          />
          {/* The textarea keeps focus and handles the keys (aria-activedescendant), so the list needs neither. */}
          <ul
            id={listboxId}
            role="listbox"
            aria-label={label}
            hidden={!expanded}
            className={cn(listboxClasses)}
          >
            {expanded &&
              matches.map((candidate, index) => (
                <li
                  key={candidate.memberId}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionVariants({ active: index === activeIndex })}
                  // Keeps focus in the textarea, so the list stays open and the caret stays put.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(candidate)}
                >
                  {/* The name follows as text, so the avatar would only say it twice. */}
                  <span aria-hidden="true" className="contents">
                    <Avatar
                      name={candidate.name}
                      size="sm"
                      {...(candidate.color === undefined ? {} : { color: candidate.color })}
                      {...(candidate.avatarUrl === undefined ? {} : { src: candidate.avatarUrl })}
                    />
                  </span>
                  <span className="min-w-0 truncate">{candidate.name}</span>
                </li>
              ))}
          </ul>
        </div>
      </Field>
      <div className="flex justify-end">
        <Button disabled={!canSend} loading={busy} onClick={send}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
