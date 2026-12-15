import { cva } from "class-variance-authority";
import { Switch as SwitchPrimitive } from "radix-ui";
import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable, interactive } from "../../lib/interactive.ts";

const trackVariants = cva(
  [
    "relative hit-area m-0 block flex-none rounded-full border-0 bg-input p-0 data-[state=checked]:bg-indicator",
    "transition-colors duration-fast ease-out group-hover:not-data-disabled:bg-border-strong group-hover:not-data-disabled:data-[state=checked]:bg-indicator-hover",
    interactive,
  ],
  {
    variants: {
      size: {
        sm: "h-4 w-7",
        md: "h-5 w-8.5",
      },
    },
    defaultVariants: { size: "md" },
  },
);

const thumbVariants = cva(
  "pointer-events-none absolute top-0.5 left-0.5 block rounded-full bg-brand-foreground shadow-xs transition-transform duration-base ease-out",
  {
    variants: {
      size: {
        sm: "size-3 data-[state=checked]:translate-x-3",
        md: "size-4 data-[state=checked]:translate-x-3.5",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export interface SwitchProps extends Omit<
  React.ComponentProps<typeof SwitchPrimitive.Root>,
  "onCheckedChange" | "onChange" | "asChild" | "children" | "ref"
> {
  /** On, controlled; leave it out (with `defaultChecked`) for an uncontrolled switch. */
  checked?: boolean;
  /** Called with the new state. */
  onChange?: (checked: boolean) => void;
  /**
   * The visible label. With a label the switch sits right-aligned in a full-width row, the settings
   * row pattern. Without it, give the switch an `aria-label`.
   */
  label?: React.ReactNode;
  /** Secondary text under the label, linked with `aria-describedby`. */
  description?: React.ReactNode;
  /**
   * Track size: `sm` 28×16px, `md` 34×20px.
   * @defaultValue "md"
   */
  size?: "sm" | "md";
  /** @defaultValue false */
  disabled?: boolean;
  /** Classes for the `<label>` around the switch and its text. */
  className?: string;
  /** The `role="switch"` button. */
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * An on/off toggle for settings that apply at once, on Radix Switch: a `role="switch"` button, with
 * a hidden native checkbox inside a form so it submits its `name` and `value`. The knob slides in
 * `base`; the whole label row is its 44px target.
 *
 * @example
 * <Switch checked={twoFactor} onChange={setTwoFactor} label="Two-factor authentication" description="Required for all admins" />
 */
export function Switch({
  onChange,
  label,
  description,
  size = "md",
  disabled = false,
  className,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: SwitchProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const describedBy = [description != null ? descriptionId : undefined, ariaDescribedBy]
    .filter(Boolean)
    .join(" ");

  return (
    <label
      className={cn(
        "group inline-flex min-h-control-md min-w-control-md items-center gap-3 has-disabled:cursor-not-allowed",
        clickable,
        label != null && "flex w-full justify-between",
        className,
      )}
    >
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
      <SwitchPrimitive.Root
        disabled={disabled}
        // The label text alone names the control; the wrapping <label> would add the description to the name.
        aria-labelledby={label != null ? labelId : undefined}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        onCheckedChange={(next) => onChange?.(next)}
        className={trackVariants({ size })}
        {...rest}
      >
        <SwitchPrimitive.Thumb className={thumbVariants({ size })} />
      </SwitchPrimitive.Root>
    </label>
  );
}
