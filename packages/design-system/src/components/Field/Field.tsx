import { createContext, use, useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";

/** What a Field tells the control inside it. */
export interface FieldControlProps {
  /** The `id` the control takes, so the Field's `<label htmlFor>` names it. */
  id: string;
  /**
   * The id of the Field's `<label>`, for a control that `<label htmlFor>` can't name, such as a
   * contenteditable (`aria-labelledby`); undefined without a label.
   */
  labelledBy: string | undefined;
  /** The id of the hint or error message, for the control's `aria-describedby`; undefined without one. */
  describedBy: string | undefined;
  /** True when the Field shows an error: the control sets `aria-invalid`. */
  invalid: boolean;
  /** True when the Field is marked required: the control sets `required`. */
  required: boolean;
}

/** A Field's width, by what it holds (spec.md › Forms). */
export type FieldWidth = "xs" | "sm" | "md" | "lg" | "full";

const fieldWidthClasses: Record<FieldWidth, string> = {
  xs: "w-field-xs max-w-full",
  sm: "w-field-sm max-w-full",
  md: "w-field-md max-w-full",
  lg: "w-field-lg max-w-full",
  full: "w-full",
};

const FieldContext = createContext<FieldControlProps | null>(null);

/**
 * The wiring of the Field around a control: its `id`, `aria-describedby`, `aria-invalid` and
 * `required`. Null outside a Field. Input, Textarea and Select read it; a custom control can too.
 */
export function useFieldControl(): FieldControlProps | null {
  return use(FieldContext);
}

/** Joins `aria-describedby` id lists, leaving out empty ones. */
export function joinIds(...ids: (string | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined === "" ? undefined : joined;
}

export interface FieldProps {
  /** The visible label, a `<label>` for the control. */
  label?: string | undefined;
  /** Helper text under the control, linked with `aria-describedby`. */
  hint?: string | undefined;
  /** Error message: replaces the hint, turns the control's border red and sets `aria-invalid`. */
  error?: string | undefined;
  /**
   * Shows a required marker after the label and sets `required` on the control.
   * @defaultValue false
   */
  required?: boolean | undefined;
  /**
   * The marker after the label of a field that may stay empty, in the screen's language:
   * "(optional)". Forms mark the optional fields rather than the required ones.
   */
  optional?: string | undefined;
  /**
   * The width, by what the field holds: `xs` a number, `sm` a time, `md` a date or a short
   * select, `lg` a long select, `full` free text. At most the width it sits in. As wide as its
   * container when left out.
   */
  width?: FieldWidth | undefined;
  /** The control's `id`; generated when left out. Give it when the control has its own `id`. */
  htmlFor?: string | undefined;
  /** The control: Input, Textarea, Select, or a custom control reading `useFieldControl()`. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Label, hint and error around any form control. It gives the control its `id`, links the hint or
 * error with `aria-describedby` and sets `aria-invalid` on error. Input, Textarea and Select take
 * `label`/`hint`/`error` themselves; use Field to wrap other controls or to lay them out yourself.
 *
 * Without a label, hint or error, inside another Field, it passes that Field's wiring through and
 * renders no box of its own.
 *
 * @example
 * <Field label="Starts" width="md">
 *   <Input type="date" />
 * </Field>
 * <Field label="Email" hint="Used for sign-in" required>
 *   <Input type="email" />
 * </Field>
 */
export function Field({
  label,
  hint,
  error,
  required = false,
  optional,
  width,
  htmlFor,
  children,
  className,
}: FieldProps) {
  const parent = use(FieldContext);
  const generatedId = useId();
  const message = error ?? hint;
  const ownChrome = label !== undefined || message !== undefined;
  const messageId = `${generatedId}-message`;
  const labelId = `${generatedId}-label`;

  const context: FieldControlProps =
    !ownChrome && parent !== null
      ? { ...parent, id: htmlFor ?? parent.id, required: required || parent.required }
      : {
          id: htmlFor ?? generatedId,
          labelledBy: label === undefined ? undefined : labelId,
          describedBy: message === undefined ? undefined : messageId,
          invalid: error !== undefined,
          required,
        };

  return (
    <FieldContext value={context}>
      <div
        className={cn(
          ownChrome ? "flex min-w-0 flex-col gap-1.5" : "contents",
          ownChrome && width !== undefined && fieldWidthClasses[width],
          className,
        )}
      >
        {label !== undefined && (
          <label id={labelId} htmlFor={context.id} className="type-label text-foreground">
            {label}
            {required && (
              <span aria-hidden="true" className="ml-0.5 text-destructive-text">
                *
              </span>
            )}
            {optional !== undefined && (
              <span className="ml-1 font-normal text-subtle-foreground">{optional}</span>
            )}
          </label>
        )}
        {children}
        {message !== undefined && (
          <p
            id={messageId}
            className={cn(
              "m-0 type-caption",
              error === undefined ? "text-subtle-foreground" : "text-destructive-text",
            )}
          >
            {message}
          </p>
        )}
      </div>
    </FieldContext>
  );
}
