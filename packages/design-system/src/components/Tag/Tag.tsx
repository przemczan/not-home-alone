import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { Icon } from "../Icon/Icon.tsx";

const tagVariants = cva(
  "inline-flex h-7 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-solid type-label transition-colors duration-fast ease-out select-none",
  {
    variants: {
      look: {
        off: "border-border-strong bg-card text-foreground",
        picked: "border-foreground bg-inverse text-inverse-foreground",
        shown: "border-border-strong bg-card text-foreground",
        hidden: "border-dashed border-input bg-transparent text-subtle-foreground",
      },
      removable: { true: "pr-0.5 pl-2.5", false: "px-2.5" },
    },
  },
);

/** A tag is 28px tall: its buttons reach the 44px touch target with `hit-area`. */
const pressableClasses = cn("relative hit-area", interactive);

export interface TagProps {
  /**
   * The filter is on: ink fill. Announced as a pressed toggle when the tag has `onClick`.
   * @defaultValue false
   */
  selected?: boolean;
  /**
   * What the toggle does: `pick` narrows what shows to it, ink-filled while `selected`;
   * `visibility` shows or hides what it names, plain while `selected` (shown), and dashed with an
   * `eye-off` in its icon's place while not (hidden).
   * @defaultValue "pick"
   */
  kind?: "pick" | "visibility";
  /**
   * With `onClick`, the toggle can't be used for now; it keeps its look, dimmed. Say why beside it.
   * @defaultValue false
   */
  disabled?: boolean;
  /** Makes the tag a toggle button (`aria-pressed`): a filter chip such as an outcome filter. */
  onClick?: () => void;
  /** Shows a × button that calls it: for applied filters. */
  onRemove?: () => void;
  /**
   * The × button's accessible name.
   * @defaultValue "Remove filter"
   */
  removeLabel?: string;
  /** A leading icon, usually `<Icon size={14} />`. */
  icon?: React.ReactNode;
  /** A trailing count, such as the results per filter. */
  count?: number;
  children?: React.ReactNode;
  className?: string;
}

/**
 * A pill-shaped filter chip. With `onClick` it is a toggle button (`aria-pressed`), ink-filled when
 * `selected`, or with `kind="visibility"` shown or hidden; with `onRemove` it gets a × to clear an
 * applied filter; with neither, a static label.
 *
 * @example
 * <Tag selected={outcomes.has("failure")} onClick={() => toggle("failure")} count={12}>Failed</Tag>
 */
export function Tag({
  selected = false,
  kind = "pick",
  disabled = false,
  onClick,
  onRemove,
  removeLabel = "Remove filter",
  icon,
  count,
  children,
  className,
}: TagProps) {
  const look =
    kind === "visibility" ? (selected ? "shown" : "hidden") : selected ? "picked" : "off";
  const content = (
    <>
      {look === "hidden" ? <Icon name="eye-off" size={14} /> : icon}
      {children}
      {count != null && <span className="font-mono opacity-70 tabular-nums">{count}</span>}
    </>
  );

  if (onRemove === undefined) {
    const classes = cn(tagVariants({ look, removable: false }), className);
    return onClick ? (
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          classes,
          pressableClasses,
          look === "picked"
            ? "hover:not-disabled:bg-primary-hover"
            : "hover:not-disabled:bg-accent",
        )}
      >
        {content}
      </button>
    ) : (
      <span className={classes}>{content}</span>
    );
  }

  return (
    <span
      className={cn(
        tagVariants({ look, removable: true }),
        // The label button fills the pill on hover, as a plain pressable tag does (`hover:` keeps it
        // to `(hover: hover)`).
        onClick !== undefined &&
          (look === "picked"
            ? "hover:has-[>button:first-child:hover]:bg-primary-hover"
            : "hover:has-[>button:first-child:hover]:bg-accent"),
        className,
      )}
    >
      {onClick ? (
        <button
          type="button"
          aria-pressed={selected}
          disabled={disabled}
          onClick={onClick}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border-0 bg-transparent p-0 text-inherit",
            pressableClasses,
          )}
        >
          {content}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5">{content}</span>
      )}
      {/* ml-1 keeps the ×'s hit area off the label's. */}
      <button
        type="button"
        aria-label={removeLabel}
        title={removeLabel}
        onClick={onRemove}
        className={cn(
          "ml-1 grid size-6 place-items-center rounded-full border-0 bg-transparent p-0 text-inherit opacity-70 transition-opacity duration-fast ease-out hover:opacity-100",
          pressableClasses,
        )}
      >
        <span aria-hidden="true">×</span>
      </button>
    </span>
  );
}
