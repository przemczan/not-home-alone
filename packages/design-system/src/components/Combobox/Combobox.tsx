import { cva } from "class-variance-authority";
import { AnimatePresence, motion } from "motion/react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useEffect, useId, useRef, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { popoverMotion, snappy, useMotionTransition } from "../../lib/motion.ts";
import { popoverContainer } from "../../lib/popover-container.ts";
import { Input, type InputProps } from "../Input/index.ts";

/** Under the input's box, as wide as it. */
const listboxClasses = [
  "z-dropdown m-0 max-h-64 w-(--radix-popover-trigger-width) list-none overflow-y-auto",
  "rounded-lg border border-solid border-border bg-popover p-1 text-foreground shadow-md",
].join(" ");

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

export interface ComboboxOption {
  /** What choosing the option puts in the input, and its key. */
  value: string;
  /** What the list shows; the value when left out. */
  label?: React.ReactNode;
}

export interface ComboboxProps extends Omit<InputProps, "onSelect" | "value" | "role"> {
  /** The input's text; the Combobox is always controlled, as any text is allowed. */
  value: string;
  /** The suggestions shown under the input, in order; already filtered by the caller. */
  options: readonly ComboboxOption[];
  /** Called with the option chosen by click or Enter; the caller puts it in `value`. */
  onSelect: (value: string) => void;
  /** Shows a loading row in the list while the options are on their way. */
  loading?: boolean;
  /**
   * The loading row's text.
   * @defaultValue "Loading…"
   */
  loadingLabel?: string;
  /**
   * Closes the list once an option is chosen; set to false when choosing leads to new options,
   * such as a folder's subfolders.
   * @defaultValue true
   */
  closeOnSelect?: boolean;
  /**
   * Opens the list when the input gets focus, for options worth showing before anything is typed,
   * such as favourites; on a touch screen there is no ArrowDown to open it.
   * @defaultValue false
   */
  openOnFocus?: boolean;
  /**
   * What Tab chooses instead of leaving the input, for a path typed one part at a time, such as a
   * folder: `"active"` the highlighted option; `"active-or-first"` that, or else the first option,
   * and while the options are loading Tab waits for them rather than leaving. With nothing to
   * choose, a closed list or Shift, Tab moves focus as usual; left out, it always does.
   */
  completeOnTab?: "active" | "active-or-first" | undefined;
  /**
   * A row the open list shows when it has no options and isn't loading; left out, the list closes
   * instead. Give it only once the options are known, so it never flashes before they arrive.
   */
  emptyLabel?: string | undefined;
  /** A note under the options, such as that more weren't shown. */
  footer?: React.ReactNode;
}

/**
 * A text input with a list of suggestions under it, in a Radix Popover, by the WAI-ARIA 1.2
 * combobox pattern with list autocomplete: any text is allowed and the list only helps. Typing or ArrowDown opens the list,
 * ArrowDown and ArrowUp move through the options (wrapping), Enter or a click chooses one, Escape
 * closes the list, and Tab leaves without choosing (or, with `completeOnTab`, chooses). Focus stays
 * in the input throughout.
 *
 * @example
 * <Combobox
 *   label="Folder"
 *   value={folder}
 *   onChange={(event) => setFolder(event.target.value)}
 *   options={folders.map((name) => ({ value: name }))}
 *   onSelect={setFolder}
 * />
 */
export function Combobox({
  value,
  options,
  onSelect,
  loading = false,
  loadingLabel = "Loading…",
  closeOnSelect = true,
  openOnFocus = false,
  completeOnTab,
  emptyLabel,
  footer,
  className,
  suffix,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  ...rest
}: ComboboxProps) {
  const listboxId = useId();
  const transition = useMotionTransition(snappy);
  /** Fills the input's box, so the list is placed under the box and as wide as it. */
  const anchorRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const expanded = open && (options.length > 0 || loading || emptyLabel !== undefined);
  const openList = () => {
    setContainer(popoverContainer(anchorRef.current));
    setOpen(true);
  };
  const optionId = (index: number): string => `${listboxId}-option-${String(index)}`;

  // Other options (another prefix, another folder) make the active position meaningless; the same
  // options in a new array, as a caller's re-render makes, keep it.
  const optionValues = options.map((option) => option.value).join("\n");
  const [shownValues, setShownValues] = useState(optionValues);
  if (shownValues !== optionValues) {
    setShownValues(optionValues);
    setActiveIndex(-1);
  }

  useEffect(() => {
    if (activeIndex < 0) return;
    const active = document.getElementById(`${listboxId}-option-${String(activeIndex)}`);
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listboxId]);

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const choose = (option: ComboboxOption) => {
    onSelect(option.value);
    if (closeOnSelect) close();
    else setActiveIndex(-1);
  };

  const move = (step: 1 | -1) => {
    if (options.length === 0) return;
    setActiveIndex((current) => {
      if (current < 0) return step === 1 ? 0 : options.length - 1;
      return (current + step + options.length) % options.length;
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    // Radix's Popover closes the list on Escape first, preventing the key's default; the key still
    // goes no further, so a Dialog or a drawer around the field doesn't take it too.
    if (event.key === "Escape" && expanded) {
      event.stopPropagation();
      close();
      return;
    }
    if (event.defaultPrevented) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (open) move(event.key === "ArrowDown" ? 1 : -1);
        else openList();
        break;
      case "Tab": {
        if (completeOnTab === undefined || !expanded || event.shiftKey) return;
        const takesFirst = completeOnTab === "active-or-first";
        const next = options[activeIndex] ?? (takesFirst ? options[0] : undefined);
        if (next !== undefined) {
          // Completing the text, not leaving the input.
          event.preventDefault();
          choose(next);
        } else if (takesFirst && loading) {
          // The options are on their way: leaving now would send the next keys to another control.
          event.preventDefault();
        }
        break;
      }
      case "Enter": {
        const active = expanded ? options[activeIndex] : undefined;
        if (active === undefined) return;
        // Choosing an option, not submitting the form around the input.
        event.preventDefault();
        choose(active);
        break;
      }
      default:
    }
  };

  const listbox = (
    <AnimatePresence>
      {expanded && (
        <PopoverPrimitive.Portal forceMount container={container}>
          {/* The input keeps focus and handles the keys (aria-activedescendant), so the list takes
              neither focus on open nor back on close. */}
          <PopoverPrimitive.Content
            asChild
            forceMount
            id={listboxId}
            role="listbox"
            aria-busy={loading}
            side="bottom"
            align="start"
            sideOffset={4}
            collisionPadding={8}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            // A press in the input's box keeps the list; the input's own blur closes it otherwise.
            onInteractOutside={(event) => {
              const box = anchorRef.current?.parentElement;
              if (event.target instanceof Node && box?.contains(event.target) === true) {
                event.preventDefault();
              }
            }}
          >
            <motion.ul
              className={listboxClasses}
              {...popoverMotion}
              transition={transition}
              // A press anywhere in the list keeps focus in the input, so the list stays open and the
              // caret stays put.
              onMouseDown={(event) => event.preventDefault()}
            >
              {options.map((option, index) => (
                <li
                  key={option.value}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionVariants({ active: index === activeIndex })}
                  onClick={() => choose(option)}
                >
                  <span className="min-w-0 truncate">{option.label ?? option.value}</span>
                </li>
              ))}
              {loading && <NoteRow>{loadingLabel}</NoteRow>}
              {!loading && options.length === 0 && emptyLabel !== undefined && (
                <NoteRow>{emptyLabel}</NoteRow>
              )}
              {footer != null && (
                <li
                  role="presentation"
                  className="px-2.5 py-2 type-caption text-subtle-foreground not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border"
                >
                  {footer}
                </li>
              )}
            </motion.ul>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      )}
    </AnimatePresence>
  );

  return (
    <PopoverPrimitive.Root
      open={expanded}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <Input
        {...rest}
        className={cn("relative", className)}
        value={value}
        // A text input that controls a listbox: the ARIA combobox role, which no native element has.
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        suffix={
          <>
            {suffix}
            <PopoverPrimitive.Anchor
              ref={anchorRef}
              className="pointer-events-none absolute inset-0"
            />
          </>
        }
        onChange={(event) => {
          onChange?.(event);
          openList();
        }}
        onKeyDown={handleKeyDown}
        onFocus={(event) => {
          onFocus?.(event);
          if (openOnFocus) openList();
        }}
        onBlur={(event) => {
          onBlur?.(event);
          close();
        }}
      />
      {listbox}
    </PopoverPrimitive.Root>
  );
}

/** A row of the list that is not an option: loading, or nothing found. */
function NoteRow({ children }: { readonly children: React.ReactNode }) {
  return (
    <li
      role="presentation"
      className="flex h-control-md items-center px-2.5 type-body-sm text-subtle-foreground"
    >
      {children}
    </li>
  );
}
