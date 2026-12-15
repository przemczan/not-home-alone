import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Field, joinIds, useFieldControl } from "../Field/index.ts";

const textareaClasses = [
  // A field shows its focus by the Ember edge and the 3px halo while typing, not the ring outline.
  "block min-h-control-md w-full resize-y rounded-md border border-solid border-input bg-card px-2.5 py-2 type-body text-foreground shadow-xs outline-none",
  "transition duration-fast ease-out placeholder:text-subtle-foreground enabled:hover:not-focus:not-aria-invalid:border-muted-foreground",
  "focus:border-ring focus:shadow-halo",
  "aria-invalid:border-destructive aria-invalid:focus:border-destructive",
  "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50",
];

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** The visible label; with `label`, `hint` or `error` the textarea is wrapped in a Field. */
  label?: string;
  /** Helper text under the textarea, linked with `aria-describedby`. */
  hint?: string;
  /** Error message: turns the border red, replaces the hint and sets `aria-invalid`. */
  error?: string;
  /** Marks the label required and sets the native `required`. */
  required?: boolean | undefined;
  /**
   * Visible lines of text; the user can resize it vertically.
   * @defaultValue 4
   */
  rows?: number;
  /** @defaultValue false */
  disabled?: boolean;
  ref?: React.Ref<HTMLTextAreaElement>;
}

type TextareaControlProps = Omit<TextareaProps, "label" | "hint" | "error">;

function TextareaControl({
  rows = 4,
  disabled = false,
  required,
  className,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ...rest
}: TextareaControlProps) {
  const field = useFieldControl();
  return (
    <textarea
      id={field?.id}
      rows={rows}
      disabled={disabled}
      required={required ?? field?.required}
      aria-describedby={joinIds(field?.describedBy, ariaDescribedBy)}
      aria-invalid={ariaInvalid ?? (field?.invalid === true ? true : undefined)}
      className={cn(textareaClasses, className)}
      {...rest}
    />
  );
}

/**
 * Multi-line text input for notes, descriptions and reasons, with optional label, hint and error.
 *
 * @example
 * <Textarea label="Internal note" rows={3} hint="Only visible to admins" />
 */
export function Textarea({ label, hint, error, required, id, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} htmlFor={id}>
      <TextareaControl required={required} {...rest} />
    </Field>
  );
}
