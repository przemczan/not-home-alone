import type * as React from "react";
import { cn } from "../../lib/cn.ts";

export interface FormActionsProps {
  /** The primary Button, a `type="submit"` naming what happens: "Save changes". */
  primary: React.ReactNode;
  /** The Cancel Button, left of the primary. */
  cancel?: React.ReactNode;
  /** A destructive Button, on the far left: "Delete the event". */
  destructive?: React.ReactNode;
  /** The server's error, an Alert above the actions. */
  error?: React.ReactNode;
  /**
   * The actions span the width and the primary takes the room left, as in a phone's sheet.
   * @defaultValue false
   */
  stretch?: boolean;
  className?: string;
}

/**
 * The actions at the end of a form (spec.md › Forms): the primary on the right, Cancel to its left,
 * a destructive action on the far left, and the server's error in an Alert above them.
 *
 * @example
 * <FormActions
 *   error={failed ? <Alert tone="danger">The folder wasn't saved. Try again.</Alert> : null}
 *   cancel={<Button variant="secondary" onClick={close}>Cancel</Button>}
 *   primary={<Button type="submit" loading={saving}>Save changes</Button>}
 * />
 */
export function FormActions({
  primary,
  cancel,
  destructive,
  error,
  stretch = false,
  className,
}: FormActionsProps) {
  return (
    <div data-slot="form-actions" className={cn("flex w-full flex-col gap-3", className)}>
      {error}
      <div className="flex items-center gap-2">
        {destructive != null && <div className="flex-none">{destructive}</div>}
        <div
          className={cn(
            "ml-auto flex min-w-0 items-center justify-end gap-2",
            stretch && "flex-1 *:last:flex-1",
          )}
        >
          {cancel}
          {primary}
        </div>
      </div>
    </div>
  );
}
