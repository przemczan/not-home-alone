import { cva } from "class-variance-authority";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type * as React from "react";
import { breakpointQueries } from "../../lib/breakpoints.ts";
import { cn } from "../../lib/cn.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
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
  "fixed inset-auto top-(--nha-picker-y) left-(--nha-picker-x) z-dropdown m-0 w-84 max-w-full overflow-visible",
  "rounded-card border border-solid border-border bg-surface-raised p-2 text-fg-1 shadow-floating",
];

const optionVariants = cva(
  [
    "grid size-control-md flex-none cursor-pointer place-items-center rounded-control border border-solid p-0 type-section-title",
    "transition-colors duration-fast ease-out focus-visible:shadow-focus",
  ],
  {
    variants: {
      // The viewer's own: the accent's tint, never a member colour.
      pressed: {
        true: "border-accent bg-accent-subtle",
        false: "border-transparent bg-transparent hover:bg-control-hover",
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
   * Where it opens: `popover`, by the trigger; `drawer`, a bottom sheet. Left out, a popover from
   * the `md` breakpoint up and a drawer on a phone.
   */
  presentation?: "popover" | "drawer";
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
  const panelId = useId();
  const groupsId = useId();
  const wide = useMediaQuery(breakpointQueries.md);
  const mode = presentation ?? (wide ? "popover" : "drawer");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(false);
  const [requested, setRequested] = useState(false);
  const [more, setMore] = useState(false);
  const [anchor, setAnchor] = useState({ x: 0, y: 0 });
  // Disabling closes it for good, so enabling it again never reopens it unasked.
  if (disabled && requested) setRequested(false);
  const open = requested && !disabled;

  const close = useCallback((focusTrigger: boolean) => {
    returnFocus.current = focusTrigger;
    setRequested(false);
  }, []);

  // Once closed, as the trigger can't take focus back while a drawer still holds it.
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    triggerRef.current?.focus();
  }, [open]);

  // Shown, or hidden, as a native popover; the first emoji takes focus either way.
  useLayoutEffect(() => {
    const popover = mode === "popover" ? popoverRef.current : null;
    if (!open) {
      popover?.hidePopover();
      return;
    }
    popover?.showPopover();
    contentRef.current?.querySelector<HTMLElement>(OPTION_SELECTOR)?.focus();
  }, [open, mode]);

  // Under the trigger, or above it when there is no room below; kept inside the viewport's width.
  useLayoutEffect(() => {
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    if (!open || mode !== "popover" || !popover || !trigger) return undefined;
    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const width = popover.offsetWidth;
      const height = popover.offsetHeight;
      const below = rect.bottom + GAP;
      const above = rect.top - GAP - height;
      const fitsBelow = below + height <= window.innerHeight;
      setAnchor({
        x: Math.max(GAP, Math.min(rect.left, window.innerWidth - width - GAP)),
        y: fitsBelow || above < 0 ? below : above,
      });
    };
    place();
    // Placed again as it grows, when "more" shows the groups.
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    resize?.observe(popover);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      resize?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, mode]);

  // A click outside closes the popover; the drawer has its backdrop for that.
  useEffect(() => {
    if (!open || mode !== "popover") return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, mode, close]);

  const pick = (emoji: string) => {
    onPick(emoji);
    close(true);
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
      case "Escape":
        // The drawer closes itself on Escape, through its onClose.
        if (mode !== "popover") return;
        close(true);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const optionButton = (option: ReactionOption) => {
    const pressed = selected?.has(option.emoji) ?? false;
    return (
      <button
        key={option.emoji}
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
                <h3 id={headingId} className="m-0 px-1 pb-1 type-overline text-fg-3">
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

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      <IconButton
        ref={triggerRef}
        label={triggerLabel}
        icon={<Icon name="smile-plus" />}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open && mode === "popover" ? panelId : undefined}
        onClick={() => {
          if (open) {
            close(false);
            return;
          }
          setMore(false);
          setRequested(true);
        }}
      />
      {mode === "popover" ? (
        <div
          ref={popoverRef}
          id={panelId}
          role="dialog"
          aria-label={title}
          popover="manual"
          className={cn(popoverClasses)}
          style={{
            "--nha-picker-x": toCssLength(anchor.x),
            "--nha-picker-y": toCssLength(anchor.y),
          }}
          onBlur={(event) => {
            // Tab past the last emoji, or out of the page's other way: the popover goes too.
            const next = event.relatedTarget;
            if (next instanceof Node && !rootRef.current?.contains(next)) close(false);
          }}
        >
          {open && content}
        </div>
      ) : (
        <Drawer
          open={open}
          onClose={() => close(true)}
          title={title}
          closeLabel={closeLabel}
          placement="bottom"
        >
          {content}
        </Drawer>
      )}
    </div>
  );
}
