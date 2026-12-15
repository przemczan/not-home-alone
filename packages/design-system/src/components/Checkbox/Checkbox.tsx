import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable, interactive } from "../../lib/interactive.ts";
import { Icon } from "../Icon/index.ts";

export interface CheckboxProps extends Omit<
  React.ComponentProps<typeof CheckboxPrimitive.Root>,
  "checked" | "defaultChecked" | "onCheckedChange" | "onChange" | "asChild" | "children" | "ref"
> {
  /** Checked, controlled; leave it out (with `defaultChecked`) for an uncontrolled checkbox. */
  checked?: boolean;
  /** Checked at first, uncontrolled. */
  defaultChecked?: boolean;
  /**
   * Mixed state, such as "select all" when only some rows are selected. Shown over `checked`.
   * @defaultValue false
   */
  indeterminate?: boolean;
  /** Called with the new checked state. */
  onChange?: (checked: boolean) => void;
  /** The visible label, beside the box. Without it, give the checkbox an `aria-label`. */
  label?: React.ReactNode;
  /** Secondary text under the label, linked with `aria-describedby`. */
  description?: React.ReactNode;
  /** @defaultValue false */
  disabled?: boolean;
  /** Classes for the `<label>` around the box and its text. */
  className?: string;
  /** The `role="checkbox"` button. */
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * A 16px checkbox on Radix Checkbox, ember when checked, with optional label and description: a
 * `role="checkbox"` button, with a hidden native checkbox inside a form so it submits its `name`
 * and `value`. The whole label row is its 44px target. Supports the indeterminate state for table
 * select-all.
 *
 * @example
 * <Checkbox checked={weekly} onChange={setWeekly} label="Send weekly report" description="Every Monday at 08:00" />
 * <Checkbox aria-label="Select all rows" indeterminate />
 */
export function Checkbox({
  checked,
  defaultChecked,
  indeterminate = false,
  onChange,
  label,
  description,
  disabled = false,
  className,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: CheckboxProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const describedBy = [description != null ? descriptionId : undefined, ariaDescribedBy]
    .filter(Boolean)
    .join(" ");

  return (
    <label
      className={cn(
        "group inline-flex min-h-control-md min-w-control-md items-center gap-2 has-disabled:cursor-not-allowed",
        clickable,
        className,
      )}
    >
      <CheckboxPrimitive.Root
        checked={indeterminate ? "indeterminate" : checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        // The label text alone names the control; the wrapping <label> would add the description to the name.
        aria-labelledby={label != null ? labelId : undefined}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        onCheckedChange={(state) => onChange?.(state === true)}
        className={cn(
          "group/box relative hit-area grid size-4 flex-none place-items-center rounded-xs border border-solid border-input bg-card p-0 text-brand-foreground shadow-xs",
          "transition-colors duration-fast ease-out group-hover:not-data-disabled:data-[state=unchecked]:border-muted-foreground",
          "group-hover:not-data-disabled:not-data-[state=unchecked]:border-indicator-hover group-hover:not-data-disabled:not-data-[state=unchecked]:bg-indicator-hover",
          "data-[state=checked]:border-indicator data-[state=checked]:bg-indicator data-[state=indeterminate]:border-indicator data-[state=indeterminate]:bg-indicator",
          interactive,
        )}
        {...rest}
      >
        {/* Both marks stay mounted and fade in `fast` by the box's state (Radix's Indicator would
            add an inline style). */}
        <Icon
          name="check"
          size={14}
          strokeWidth={3}
          className="col-start-1 row-start-1 opacity-0 transition-opacity duration-fast ease-out group-data-[state=checked]/box:opacity-100"
        />
        <Icon
          name="minus"
          size={14}
          strokeWidth={3}
          className="col-start-1 row-start-1 opacity-0 transition-opacity duration-fast ease-out group-data-[state=indeterminate]/box:opacity-100"
        />
      </CheckboxPrimitive.Root>
      {label != null && (
        <span className="flex flex-col group-has-disabled:opacity-50">
          <span id={labelId} className="type-label text-foreground">
            {label}
          </span>
          {description != null && (
            <span id={descriptionId} className="type-caption text-subtle-foreground">
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}
