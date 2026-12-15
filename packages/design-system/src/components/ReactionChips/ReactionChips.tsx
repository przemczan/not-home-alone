import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable } from "../../lib/interactive.ts";
import { Tooltip } from "../Tooltip/index.ts";

/** A chip is 28px tall: it reaches the 44px touch target with `hit-area`. */
const chipVariants = cva(
  [
    "relative hit-area inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-full border border-solid px-2 type-body-sm",
    "transition-colors duration-fast ease-out select-none",
  ],
  {
    variants: {
      // Neutral, or the accent when the viewer is among those who reacted; never a member colour.
      pressed: {
        true: "border-indicator bg-brand-subtle text-brand-subtle-foreground",
        false: "border-border bg-card text-muted-foreground",
      },
      // Read-only chips are content to read, not a control turned off: full strength, no hover
      // fill, and still focusable for their tooltips.
      disabled: { true: "cursor-default", false: clickable },
    },
    compoundVariants: [
      { pressed: false, disabled: false, className: "hover:bg-accent hover:text-foreground" },
      { pressed: true, disabled: false, className: "hover:border-indicator-hover" },
    ],
  },
);

/** One emoji's reactions on a message. */
export interface ReactionChip {
  /** The emoji, drawn by the device's own emoji font (decision 0009). */
  emoji: string;
  /** How many members reacted with it. */
  count: number;
  /** Whether the viewer is among those who reacted: the chip shows pressed. */
  pressed: boolean;
  /** The chip's accessible name, such as "Thumbs up: Anna and Tom", translated by the caller. */
  label: string;
  /** Who reacted, for the tooltip, such as "Anna, Tom". */
  tooltip: string;
}

export interface ReactionChipsProps {
  /** The reactions, in the order shown. */
  chips: readonly ReactionChip[];
  /** Called with a chip's emoji when it is pressed: the caller adds or takes back the viewer's. */
  onToggle: (emoji: string) => void;
  /** The group's accessible name, such as "Reactions". */
  label: string;
  /**
   * Read-only: the chips are shown, and still focusable with their tooltips, but don't toggle,
   * such as without the right to react or in a closed conversation.
   * @defaultValue false
   */
  disabled?: boolean;
  /** Placed after the chips, usually a ReactionPicker. */
  add?: React.ReactNode;
  className?: string;
}

/**
 * The reactions under a chat message: one chip per emoji with its count, a toggle button
 * (`aria-pressed`) that is pressed, in the accent, when the viewer reacted with it, and a tooltip
 * naming who did. Neutral otherwise, never in members' colours (decision 0007). Emoji are plain
 * text in the device's own font (decision 0009).
 *
 * @example
 * <ReactionChips
 *   label="Reactions"
 *   chips={[{ emoji: "👍", count: 2, pressed: true, label: "Thumbs up: you and Tom", tooltip: "You, Tom" }]}
 *   onToggle={toggleReaction}
 *   add={<ReactionPicker {...pickerProps} />}
 * />
 */
export function ReactionChips({
  chips,
  onToggle,
  label,
  disabled = false,
  add,
  className,
}: ReactionChipsProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-1", className)}
    >
      {chips.map((chip) => (
        <Tooltip key={chip.emoji} content={chip.tooltip}>
          <button
            type="button"
            aria-pressed={chip.pressed}
            aria-label={chip.label}
            // Still focusable when read-only, so its name and tooltip can be read.
            aria-disabled={disabled || undefined}
            className={chipVariants({ pressed: chip.pressed, disabled })}
            onClick={() => {
              if (!disabled) onToggle(chip.emoji);
            }}
          >
            <span aria-hidden="true">{chip.emoji}</span>
            <span aria-hidden="true" className="font-medium tabular-nums">
              {chip.count}
            </span>
          </button>
        </Tooltip>
      ))}
      {add}
    </div>
  );
}
