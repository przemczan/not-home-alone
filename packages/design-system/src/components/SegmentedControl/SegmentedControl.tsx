import { cva } from "class-variance-authority";
import { ToggleGroup } from "radix-ui";
import { useRef, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";

const segmentedVariants = cva(
  "inline-flex flex-none gap-0.5 rounded-md border border-solid border-border bg-muted p-0.5",
  {
    variants: {
      size: {
        md: "h-control-md",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const segmentVariants = cva(
  [
    // rounded-sm: the group's 12px less its 1px border and 2px padding, to the scale's nearest step.
    "relative hit-area inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border-0 bg-transparent px-2.5 text-muted-foreground",
    "transition-colors duration-fast ease-out hover:text-foreground",
    interactive,
    "aria-checked:bg-card aria-checked:text-foreground aria-checked:shadow-xs aria-checked:ring-1 aria-checked:ring-border",
  ],
  {
    variants: {
      size: {
        md: "type-label",
      },
    },
    defaultVariants: { size: "md" },
  },
);

/** One option of a SegmentedControl. */
export interface SegmentedOption {
  value: string;
  label: React.ReactNode;
  /** Shown before the label, usually `<Icon size={14} />`. */
  icon?: React.ReactNode;
}

export interface SegmentedControlProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "defaultValue" | "role"
> {
  /**
   * 2 to 5 short options: plain strings (value and label alike) or `{ value, label, icon }`.
   * @defaultValue []
   */
  options?: (string | SegmentedOption)[];
  /** The selected value, controlled. */
  value?: string;
  /** The value selected first, uncontrolled. */
  defaultValue?: string;
  /** Called with the value the user selects. */
  onChange?: (value: string) => void;
  /**
   * Height: `md` 44px; each segment reaches the 44px touch target with `hit-area`.
   * @defaultValue "md"
   */
  size?: "md";
}

/** The keys that move between segments, which select the segment they land on. */
const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * A compact single-choice toggle for time ranges, view modes and chart types: a Radix
 * ToggleGroup, a `radiogroup` of `radio` buttons. Tab reaches the selected option; the arrow keys,
 * Home and End move and select, as in a radio group. Name it with `aria-label`.
 *
 * @example
 * <SegmentedControl aria-label="Range" options={["24h", "7d", "30d", "90d"]} value={range} onChange={setRange} />
 */
export function SegmentedControl({
  options = [],
  value,
  defaultValue,
  onChange,
  size = "md",
  className,
  dir,
  onKeyDown,
  onBlur,
  ...rest
}: SegmentedControlProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const selected = value ?? uncontrolledValue;
  /** Set by an arrow, Home or End: the segment Radix moves focus to next gets selected too. */
  const navigating = useRef(false);
  const items = options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option,
  );

  const select = (next: string) => {
    if (next === selected) return;
    setUncontrolledValue(next);
    onChange?.(next);
  };

  return (
    <ToggleGroup.Root
      type="single"
      {...rest}
      dir={dir === "rtl" ? "rtl" : dir === "ltr" ? "ltr" : undefined}
      // Always controlled here; a click on the selected segment would clear it, which a radio
      // group never does, so an empty value is ignored.
      value={selected ?? ""}
      onValueChange={(next) => {
        if (next !== "") select(next);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (navigationKeys.has(event.key)) navigating.current = true;
      }}
      onBlur={(event) => {
        onBlur?.(event);
        // A key that moved nowhere (Home on the first) mustn't select whatever is focused next.
        if (!event.currentTarget.contains(event.relatedTarget)) navigating.current = false;
      }}
      className={cn(segmentedVariants({ size }), className)}
    >
      {items.map((item) => (
        <ToggleGroup.Item
          key={item.value}
          value={item.value}
          onFocus={() => {
            if (!navigating.current) return;
            navigating.current = false;
            select(item.value);
          }}
          className={segmentVariants({ size })}
        >
          {item.icon}
          <span>{item.label}</span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
