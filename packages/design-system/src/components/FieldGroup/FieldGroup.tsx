import type * as React from "react";
import { cn } from "../../lib/cn.ts";

export interface FieldGroupProps {
  /** The group's name, its `legend`: "When", "Details", "Who". */
  legend: React.ReactNode;
  /** The group's Fields and FieldRows, 16px apart. A switch that changes the group comes first. */
  children?: React.ReactNode;
  /**
   * Disables every control in the group, as a `fieldset` does.
   * @defaultValue false
   */
  disabled?: boolean;
  className?: string;
}

/**
 * A group of a form's fields: a `fieldset` named by its 16px `legend`. In a form's column of
 * fields 16px apart, as FormDialog's body, groups end up 24px apart, each after the first under a
 * hairline (spec.md › Forms).
 *
 * @example
 * <FieldGroup legend="When">
 *   <FieldRow>
 *     <Field label="Date" width="md"><Input type="date" /></Field>
 *     <Field label="Time" width="sm"><Input type="time" /></Field>
 *   </FieldRow>
 * </FieldGroup>
 */
export function FieldGroup({ legend, children, disabled = false, className }: FieldGroupProps) {
  return (
    <fieldset
      disabled={disabled}
      className={cn(
        "m-0 flex min-w-0 flex-col gap-4 border-0 p-0",
        // In a form's column of fields 16px apart, a group after the first is 24px further down,
        // under a hairline.
        "not-first:mt-2 not-first:border-t not-first:border-solid not-first:border-border not-first:pt-6",
        className,
      )}
    >
      {/* A legend can't be a flex item: its float keeps it in the fieldset's flow. */}
      <legend className="float-left m-0 w-full p-0 type-card-title text-foreground">
        {legend}
      </legend>
      {children}
    </fieldset>
  );
}
