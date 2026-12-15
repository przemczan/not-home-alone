import { cva } from "class-variance-authority";
import { AnimatePresence, motion } from "motion/react";
import { Popover } from "radix-ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type * as React from "react";
import { breakpointQueries } from "../../lib/breakpoints.ts";
import { cn } from "../../lib/cn.ts";
import { clickable } from "../../lib/interactive.ts";
import { usePopoverContainer } from "../../lib/popover-container.ts";
import { popoverMotion, snappy, useMotionTransition } from "../../lib/motion.ts";
import { useMediaQuery } from "../../lib/useMediaQuery.ts";
import { Drawer } from "../Drawer/index.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";

/** The gap between the trigger and the popover, and the popover and the viewport's edge, in px. */
const GAP = 4;

/** The emoji buttons the arrow keys move between. */
const OPTION_SELECTOR = "[data-reaction-option]";

/** By the trigger, as wide as the six quick emoji and the "more" button. */
const popoverClasses = [
  "z-dropdown w-84 max-w-(--radix-popover-content-available-width) origin-(--radix-popover-content-transform-origin)",
  "rounded-lg border border-solid border-border bg-popover p-2 text-foreground shadow-md",
].join(" ");

// The panel's corner is 16px and its padding 8px, so an emoji's is 8px: concentric. The groups
// scroll, so the focus ring is drawn inside.
const optionVariants = cva(
  [
    "grid size-control-md flex-none place-items-center rounded-sm border border-solid p-0 type-section-title",
    "transition-colors duration-fast ease-out focus-ring-inset",
    clickable,
  ],
  {
    variants: {
      // The viewer's own: the accent's tint, never a member colour.
      pressed: {
        true: "border-indicator bg-brand-subtle",
        false: "border-transparent bg-transparent hover:bg-accent",
      },
    },
  },
);

/** One emoji the picker offers. */
export interface ReactionOption {
  /** The emoji, drawn by the device's own emoji font (decision 0009). */
  emoji: string;
  /** Its accessible name, translated, such as "Thumbs up". */
  name: string;
}

/** A group of the fuller set, such as "Smileys". */
export interface ReactionOptionGroup {
  /** The group's heading. */
  label: string;
  options: readonly ReactionOption[];
}

export interface ReactionPickerProps {
  /** The trigger's accessible name and tooltip, such as "Add reaction"; its icon is `smile-plus`. */
  triggerLabel: string;
  /** The quick reactions, six of them, shown first. */
  quick: readonly ReactionOption[];
  /** The fuller set, by group, shown after "more" is pressed. */
  groups: readonly ReactionOptionGroup[];
  /** The name of the button that shows the groups, such as "More reactions". */
  moreLabel: string;
  /** The picker's name, and the drawer's heading, such as "Reactions". */
  title: string;
  /** The emoji the viewer already gave: shown pressed. */
  selected?: ReadonlySet<string>;
  /** Called with the emoji chosen; the picker then closes. */
  onPick: (emoji: string) => void;
  /** @defaultValue false */
  disabled?: boolean;
  /**
   * Where it opens: `popover`, by the trigger; `drawer`, a bottom sheet; `inline`, shown in place
   * with no trigger, inside a sheet of its own such as a message's actions. Left out, a popover
   * from the `md` breakpoint up and a drawer on a phone.
   */
  presentation?: "popover" | "drawer" | "inline";
  /**
   * The drawer's close button's name in the screen's language.
   * @defaultValue "Close"
   */
  closeLabel?: string;
  /** Classes for the wrapper around the trigger. */
  className?: string;
}

/**
 * Picks an emoji reaction for a chat message (decision 0009): an IconButton opens six quick
 * reactions and a "more" button that shows the fuller set by group. A popover by the trigger on a
 * wide screen, a bottom Drawer on a phone. Each emoji is a button named by its `name`, pressed when
 * the viewer already gave it; choosing one calls `onPick` and closes. ArrowLeft and ArrowRight move
 * between the emoji (wrapping), Home and End jump; Escape, or a click outside, closes, and focus
 * goes back to the trigger. Emoji are plain text in the device's own font: no images or fonts.
 *
 * @example
 * <ReactionPicker
 *   triggerLabel="Add reaction"
 *   title="Reactions"
 *   moreLabel="More reactions"
 *   quick={[{ emoji: "👍", name: "Thumbs up" }, { emoji: "❤️", name: "Red heart" }]}
 *   groups={[{ label: "Smileys", options: [{ emoji: "😀", name: "Grinning face" }] }]}
 *   selected={new Set(["👍"])}
 *   onPick={(emoji) => toggleReaction(emoji)}
 * />
 */
export function ReactionPicker({
  triggerLabel,
  quick,
  groups,
  moreLabel,
  title,
  selected,
  onPick,
  disabled = false,
  presentation,
  closeLabel = "Close",
  className,
}: ReactionPickerProps) {
  const groupsId = useId();
  const wide = useMediaQuery(breakpointQueries.md);
  const mode = presentation ?? (wide ? "popover" : "drawer");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { anchorRef, container } = usePopoverContainer();
  const firstOptionRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const [requested, setRequested] = useState(false);
  const [more, setMore] = useState(false);
  const transition = useMotionTransition(snappy);
  // Disabling closes it for good, so enabling it again never reopens it unasked.
  if (disabled && requested) setRequested(false);
  const open = requested && !disabled;

  const close = useCallback((focusTrigger: boolean) => {
    returnFocus.current = focusTrigger;
    setRequested(false);
  }, []);

  const openPicker = () => {
    setMore(false);
    setRequested(true);
  };

  // The drawer's: once closed, as the trigger can't take focus back while the drawer still holds
  // it. The popover gives focus back itself.
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    triggerRef.current?.focus();
  }, [open]);

  const pick = (emoji: string) => {
    onPick(emoji);
    if (mode !== "inline") close(true);
  };

  const onContentKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const options = Array.from(
      contentRef.current?.querySelectorAll<HTMLElement>(OPTION_SELECTOR) ?? [],
    );
    const current = options.findIndex((option) => option === document.activeElement);
    const focusAt = (index: number) => options[(index + options.length) % options.length]?.focus();
    switch (event.key) {
      case "ArrowRight":
        focusAt(current + 1);
        break;
      case "ArrowLeft":
        focusAt(current < 0 ? -1 : current - 1);
        break;
      case "Home":
        focusAt(0);
        break;
      case "End":
        focusAt(-1);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const optionButton = (option: ReactionOption, index: number, options: readonly unknown[]) => {
    const pressed = selected?.has(option.emoji) ?? false;
    return (
      <button
        key={option.emoji}
        // The first quick emoji takes focus as the picker opens.
        {...(options === quick && index === 0 && { ref: firstOptionRef })}
        type="button"
        data-reaction-option=""
        aria-label={option.name}
        title={option.name}
        aria-pressed={pressed}
        className={optionVariants({ pressed })}
        onClick={() => pick(option.emoji)}
      >
        <span aria-hidden="true">{option.emoji}</span>
      </button>
    );
  };

  const content = (
    <div ref={contentRef} className="flex flex-col gap-2" onKeyDown={onContentKeyDown}>
      <div className="flex flex-wrap items-center gap-0.5">
        {quick.map(optionButton)}
        <IconButton
          label={moreLabel}
          icon={<Icon name="plus" />}
          aria-expanded={more}
          aria-controls={more ? groupsId : undefined}
          onClick={() => setMore((shown) => !shown)}
        />
      </div>
      {more && (
        <div id={groupsId} className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {groups.map((group, index) => {
            const headingId = `${groupsId}-group-${String(index)}`;
            return (
              <section key={group.label} aria-labelledby={headingId}>
                <h3 id={headingId} className="m-0 px-1 pb-1 type-overline text-subtle-foreground">
                  {group.label}
                </h3>
                <div className="flex flex-wrap gap-0.5">{group.options.map(optionButton)}</div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );

  if (mode === "inline") {
    return (
      <div role="group" aria-label={title} className={className}>
        {content}
      </div>
    );
  }

  if (mode === "drawer") {
    return (
      <div className={cn("relative inline-flex", className)}>
        <IconButton
          ref={triggerRef}
          label={triggerLabel}
          icon={<Icon name="smile-plus" />}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openPicker}
        />
        <Drawer
          open={open}
          onClose={() => close(true)}
          title={title}
          closeLabel={closeLabel}
          placement="bottom"
          initialFocus={firstOptionRef}
        >
          {content}
        </Drawer>
      </div>
    );
  }

  return (
    <div ref={anchorRef} className={cn("relative inline-flex", className)}>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          if (next) openPicker();
          else close(false);
        }}
      >
        <Popover.Trigger asChild>
          <IconButton
            ref={triggerRef}
            label={triggerLabel}
            icon={<Icon name="smile-plus" />}
            disabled={disabled}
          />
        </Popover.Trigger>
        <AnimatePresence>
          {open && (
            <Popover.Portal forceMount container={container}>
              <Popover.Content
                asChild
                forceMount
                align="start"
                sideOffset={GAP}
                collisionPadding={GAP}
                aria-label={title}
                onOpenAutoFocus={(event) => {
                  event.preventDefault();
                  firstOptionRef.current?.focus();
                }}
              >
                <motion.div className={popoverClasses} {...popoverMotion} transition={transition}>
                  {content}
                </motion.div>
              </Popover.Content>
            </Popover.Portal>
          )}
        </AnimatePresence>
      </Popover.Root>
    </div>
  );
}
