import type * as React from "react";
import { cn } from "../../lib/cn.ts";

export interface FieldRowProps {
  /** The Fields side by side, each with the `width` its content needs. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Fields side by side, 8px apart, on one row at 360px too, such as a date and a time. A field of
 * `full` width takes the room left.
 *
 * @example
 * <FieldRow>
 *   <Field label="Date" width="md"><Input type="date" /></Field>
 *   <Field label="Time" width="sm"><Input type="time" /></Field>
 * </FieldRow>
 */
export function FieldRow({ children, className }: FieldRowProps) {
  return (
    <div className={cn("flex min-w-0 items-start gap-2 *:min-w-0 *:shrink", className)}>
      {children}
    </div>
  );
}
