import { cva } from "class-variance-authority";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type * as React from "react";
import { interactive } from "../../lib/interactive.ts";
import type { MemberColour } from "../../lib/memberColour.ts";
import { Avatar } from "../Avatar/index.ts";
import { Field } from "../Field/index.ts";
import {
  applyEdit,
  diffEdit,
  findMentionQuery,
  insertMention,
  matchesMentionQuery,
} from "../MentionInput/mention-ranges.ts";
import { Textarea, type TextareaProps } from "../Textarea/index.ts";
import type { MentionValue } from "./mention-value.ts";

/** As wide as the textarea, as the Combobox's list, under it or above it by `listPlacement`. */
const listboxVariants = cva(
  [
    "absolute right-0 left-0 z-dropdown m-0 max-h-64 list-none overflow-y-auto",
    "rounded-lg border border-solid border-border bg-popover p-1 text-foreground shadow-md",
  ],
  {
    variants: {
      placement: {
        below: "top-full mt-1",
        above: "bottom-full mb-1",
      },
    },
  },
);

/** Where the list of members opens: under the textarea, or above it for one at the screen's foot. */
export type MentionListPlacement = "below" | "above";

const optionVariants = cva(
  [
    "flex h-control-md items-center gap-2 rounded-sm px-2.5 type-body-sm text-foreground hover:bg-accent",
    interactive,
  ],
  {
    variants: {
      active: {
        true: "bg-accent",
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

export interface MentionTextareaProps extends Omit<
  TextareaProps,
  "value" | "defaultValue" | "onChange" | "role"
> {
  /** The text and its mentions; the caller keeps it (`emptyMentionValue` to start). */
  value: MentionValue;
  /** Called with the new text and mentions on every edit, and when a member is chosen. */
  onValueChange: (value: MentionValue) => void;
  /** The members who can be mentioned, in the order the list shows them. */
  candidates: readonly MentionCandidate[];
  /** The listbox's accessible name, such as "Members". */
  listLabel: string;
  /**
   * Where the list opens: `above` for a composer at the foot of the screen, where a list below
   * would run off it.
   * @defaultValue "below"
   */
  listPlacement?: MentionListPlacement;
}

/**
 * A controlled textarea with @mentions (decision 0014), by the same WAI-ARIA combobox pattern as
 * the Combobox: typing `@` at the start or after whitespace, then letters, lists the members whose
 * name has a word starting with them, whatever the case and accents, each with their avatar; the
 * first is active. ArrowDown and ArrowUp move (wrapping), Enter, Tab or a click chooses, Escape
 * closes the list only. Choosing puts `@Name ` in the text as a mention; an edit inside a
 * mention's characters turns it back into plain text.
 *
 * While the list is open it takes those keys; otherwise every key reaches `onKeyDown`, so the
 * caller decides what Enter or Escape does (send, cancel a reply). Ctrl/Cmd+Enter always reaches
 * it. `label`, `hint` and `error` wrap it in a Field, as Textarea does. MentionInput is a comment
 * box built on it.
 *
 * @example
 * const [value, setValue] = useState(emptyMentionValue);
 * <MentionTextarea
 *   aria-label="Message"
 *   listLabel="Members"
 *   rows={1}
 *   value={value}
 *   onValueChange={setValue}
 *   candidates={members.map((m) => ({ memberId: m.id, name: m.displayName, color: m.color }))}
 *   onKeyDown={(event) => {
 *     if (event.key === "Enter" && !event.shiftKey) {
 *       event.preventDefault();
 *       send(mentionValueToSegments(value));
 *     }
 *   }}
 * />
 */
export function MentionTextarea({
  value,
  onValueChange,
  candidates,
  listLabel,
  listPlacement = "below",
  label,
  hint,
  error,
  required,
  id,
  disabled = false,
  ref,
  onKeyDown,
  onKeyUp,
  onClick,
  onSelect,
  onBlur,
  ...rest
}: MentionTextareaProps) {
  const listboxId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  // Where to put the caret once the text a choice made is on the page.
  const pendingCaret = useRef<number | null>(null);
  // The text this component last gave the caller: any other is the caller's (cleared after sending,
  // a message to edit), which closes the list.
  const [ownText, setOwnText] = useState(value.text);
  if (ownText !== value.text) {
    setOwnText(value.text);
    setOpen(false);
  }

  // The textarea for both the caller and this component.
  const setTextarea = (node: HTMLTextAreaElement | null) => {
    textareaRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const { text, mentions } = value;
  const query = findMentionQuery(text, caret, mentions);
  const matches =
    query === null
      ? []
      : candidates.filter((candidate) => matchesMentionQuery(candidate.name, query.query));
  const expanded = open && !disabled && matches.length > 0;
  const optionId = (index: number): string => `${listboxId}-option-${String(index)}`;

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
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, expanded, listboxId]);

  const change = (next: MentionValue) => {
    setOwnText(next.text);
    onValueChange(next);
  };

  const choose = (candidate: MentionCandidate) => {
    if (query === null) return;
    const next = insertMention(text, mentions, query, candidate);
    pendingCaret.current = next.caret;
    setCaret(next.caret);
    setOpen(false);
    change({ text: next.text, mentions: next.ranges });
  };

  const move = (step: 1 | -1) => {
    setActiveIndex((current) => (current + step + matches.length) % matches.length);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl/Cmd+Enter is the caller's (send), list or not; Shift+Tab leaves the field backwards. An
    // IME composing a word keeps Enter and the arrows for its own candidates.
    const modified = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    if (expanded && !modified && !event.nativeEvent.isComposing) {
      switch (event.key) {
        case "ArrowDown":
        case "ArrowUp":
          event.preventDefault();
          move(event.key === "ArrowDown" ? 1 : -1);
          return;
        case "Enter":
        case "Tab": {
          const active = matches[activeIndex];
          if (active === undefined) break;
          // Choosing a member, not a new line, sending or leaving the field.
          event.preventDefault();
          choose(active);
          return;
        }
        case "Escape":
          // Closes the list only, not a dialog or drawer the field sits in, nor a reply being written.
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          return;
        default:
      }
    }
    onKeyDown?.(event);
  };

  /** Keeps the caret, which decides the `@` being typed, in step as it moves. */
  const trackCaret = (event: React.SyntheticEvent<HTMLTextAreaElement>) => {
    setCaret(event.currentTarget.selectionEnd);
  };

  return (
    <Field label={label} hint={hint} error={error} required={required} htmlFor={id}>
      <div className="relative">
        <Textarea
          {...rest}
          ref={setTextarea}
          value={text}
          disabled={disabled}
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
            setCaret(position);
            setOpen(true);
            change({ text: after, mentions: applyEdit(mentions, diffEdit(text, after, position)) });
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={(event) => {
            trackCaret(event);
            onKeyUp?.(event);
          }}
          onClick={(event) => {
            trackCaret(event);
            onClick?.(event);
          }}
          onSelect={(event) => {
            trackCaret(event);
            onSelect?.(event);
          }}
          onBlur={(event) => {
            setOpen(false);
            onBlur?.(event);
          }}
        />
        {/* The textarea keeps focus and handles the keys (aria-activedescendant), so the list needs neither. */}
        <ul
          id={listboxId}
          role="listbox"
          aria-label={listLabel}
          hidden={!expanded}
          className={listboxVariants({ placement: listPlacement })}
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
  );
}
