import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable, interactive } from "../../lib/interactive.ts";

export interface RadioProps extends Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Item>,
  "value" | "checked" | "onChange" | "asChild" | "children" | "ref"
> {
  /**
   * The value it stands for, submitted with `name` inside a form.
   * @defaultValue "on"
   */
  value?: string;
  /** Checked, controlled; leave it out (with `defaultChecked`) for an uncontrolled radio. */
  checked?: boolean | undefined;
  /** Checked at first, uncontrolled. */
  defaultChecked?: boolean | undefined;
  /** The name it is submitted under inside a form. */
  name?: string | undefined;
  /** Called with `true` when the user selects this radio. */
  onChange?: (checked: boolean) => void;
  /** The visible label, beside the dot. Without it, give the radio an `aria-label`. */
  label?: React.ReactNode;
  /** Secondary text under the label, linked with `aria-describedby`. */
  description?: React.ReactNode;
  /** @defaultValue false */
  disabled?: boolean | undefined;
  /** Classes for the `<label>` around the dot and its text. */
  className?: string;
  /** The `role="radio"` button. */
  ref?: React.Ref<HTMLButtonElement>;
}

type RadioRowProps = Omit<
  RadioProps,
  "checked" | "defaultChecked" | "name" | "onChange" | "value" | "required"
> & {
  value: string;
  /** Drawn as a radio card: a bordered box, the whole of it the label. */
  card?: boolean;
  /** A radio card's icon, between the dot and the text. */
  icon?: React.ReactNode;
};

/** A radio card's box: hover shows on the unchecked ones, the checked one is tinted and ringed. */
const cardClasses = [
  "flex w-full gap-3 rounded-md border border-solid border-border-strong bg-card px-3.5 py-3 text-left",
  "transition-colors duration-fast ease-out hover:not-has-disabled:not-has-aria-checked:bg-accent",
  "has-aria-checked:border-transparent has-aria-checked:bg-brand-subtle has-aria-checked:ring-2 has-aria-checked:ring-indicator has-aria-checked:ring-inset",
];

/** The label row around a Radix radio item: the dot, then its label and description. */
function RadioRow({
  value,
  label,
  description,
  disabled = false,
  card = false,
  icon,
  className,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: RadioRowProps) {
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
        card && cardClasses,
        className,
      )}
    >
      <RadioGroupPrimitive.Item
        value={value}
        disabled={disabled}
        // The label text alone names the control; the wrapping <label> would add the description to the name.
        aria-labelledby={label != null ? labelId : undefined}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        className={cn(
          "relative hit-area grid size-4 flex-none place-items-center rounded-full border border-solid border-input bg-card p-0 shadow-xs",
          "transition-colors duration-fast ease-out group-hover:not-data-disabled:data-[state=unchecked]:border-muted-foreground data-[state=checked]:border-indicator",
          interactive,
        )}
        {...rest}
      >
        {/* Always mounted, so the dot fades in `fast` instead of popping in. */}
        <RadioGroupPrimitive.Indicator
          forceMount
          className="block size-2 rounded-full bg-indicator transition-opacity duration-fast ease-out data-[state=unchecked]:opacity-0"
        />
      </RadioGroupPrimitive.Item>
      {card && icon != null && (
        <span
          aria-hidden="true"
          className="grid size-9 flex-none place-items-center rounded-md bg-secondary text-muted-foreground group-has-disabled:opacity-50"
        >
          {icon}
        </span>
      )}
      {label != null && (
        <span className="flex min-w-0 flex-col group-has-disabled:opacity-50">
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

/**
 * A single radio on Radix RadioGroup, with optional label and description: a `role="radio"`
 * button, with a hidden native radio inside a form so it submits its `name` and `value`. On its own
 * it is a group of one: radios that share a `name` don't uncheck each other, so a list of options
 * is always a `RadioGroup`, which gives the arrow keys.
 *
 * @example
 * <Radio name="consent" value="yes" label="I agree" checked={agreed} onChange={() => setAgreed(true)} />
 */
export function Radio({
  value = "on",
  checked,
  defaultChecked,
  name,
  required,
  onChange,
  disabled,
  ...rest
}: RadioProps) {
  return (
    // A radio on its own still needs Radix's group around it; it adds no role of its own.
    <RadioGroupPrimitive.Root
      role="none"
      className="contents"
      name={name}
      required={required}
      disabled={disabled}
      value={checked === undefined ? undefined : checked ? value : ""}
      defaultValue={defaultChecked === true ? value : undefined}
      onValueChange={() => onChange?.(true)}
    >
      <RadioRow value={value} {...rest} />
    </RadioGroupPrimitive.Root>
  );
}

/** One option of a RadioGroup. */
export interface RadioGroupOption {
  value: string;
  label: React.ReactNode;
  /** Secondary text under the label. */
  description?: React.ReactNode;
  /** An icon beside the label, shown by the `card` variant. */
  icon?: React.ReactNode;
  /** @defaultValue false */
  disabled?: boolean;
}

export interface RadioGroupProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "onChange" | "defaultValue" | "role" | "dir"
> {
  /**
   * The options, 2 to 5 mutually exclusive choices.
   * @defaultValue []
   */
  options?: RadioGroupOption[];
  /** The selected value, controlled. */
  value?: string;
  /** The value selected first, uncontrolled. */
  defaultValue?: string;
  /** Called with the value the user selects. */
  onChange?: (value: string) => void;
  /**
   * Lays the options out in a column or a row.
   * @defaultValue "column"
   */
  direction?: "row" | "column";
  /**
   * `plain` rows of a dot and its text, or `card`: each option a bordered radio card, the whole
   * card its label, for a choice that changes the rest of a form.
   * @defaultValue "plain"
   */
  variant?: "plain" | "card";
  /** The group's visible label, naming the `radiogroup`. Without it, give the group an `aria-label`. */
  label?: React.ReactNode;
  /** The `name` the radios are submitted under inside a form. */
  name?: string;
  /**
   * Requires a choice before a form submits.
   * @defaultValue false
   */
  required?: boolean;
  /** @defaultValue false */
  disabled?: boolean;
}

/**
 * A `radiogroup` of radios on Radix RadioGroup: Tab moves into the group at the chosen radio, the
 * arrow keys move and select, as the browser does for native radios. Inside a form, hidden native
 * radios submit the chosen value under `name`.
 *
 * @example
 * <RadioGroup
 *   label="Notify by"
 *   value={channel}
 *   onChange={setChannel}
 *   options={[{ value: "email", label: "Email", description: "Default" }, { value: "sms", label: "SMS" }]}
 * />
 */
export function RadioGroup({
  options = [],
  value,
  defaultValue,
  onChange,
  direction = "column",
  variant = "plain",
  label,
  name,
  required = false,
  disabled = false,
  className,
  ...rest
}: RadioGroupProps) {
  const id = useId();
  const labelId = `${id}-label`;

  return (
    <RadioGroupPrimitive.Root
      aria-labelledby={label != null ? labelId : undefined}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onChange}
      name={name}
      required={required}
      disabled={disabled}
      {...rest}
      className={cn("flex flex-col gap-2", className)}
    >
      {label != null && (
        <span id={labelId} className="type-label text-foreground">
          {label}
        </span>
      )}
      <div
        className={cn(
          "flex",
          // Each row is already 44px tall, so a column needs no gap between them; cards do.
          direction === "column" && "flex-col",
          direction === "row" && variant === "plain" && "flex-row flex-wrap gap-x-5",
          // Cards in a row share its width, all as tall as the tallest.
          direction === "row" && variant === "card" && "flex-row *:min-w-0 *:flex-1",
          variant === "card" && "gap-2",
        )}
      >
        {options.map((option) => (
          <RadioRow
            key={option.value}
            value={option.value}
            label={option.label}
            description={option.description}
            disabled={disabled || option.disabled}
            card={variant === "card"}
            icon={option.icon}
          />
        ))}
      </div>
    </RadioGroupPrimitive.Root>
  );
}
