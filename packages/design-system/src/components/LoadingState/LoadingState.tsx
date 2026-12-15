import { useEffect, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";

/** How long loading may take before the "taking longer" line shows (spec.md › Page layout). */
export const SLOW_LOADING_MS = 10_000;

export interface LoadingStateProps {
  /** Names what loads for screen readers, in the screen's language: "Loading lists". */
  label: string;
  /**
   * How many row-sized skeletons stand in for the rows to come.
   * @defaultValue 3
   */
  rows?: number;
  /** The line shown once loading takes over 10 seconds: "This is taking longer than usual." */
  slowMessage?: React.ReactNode;
  className?: string;
}

/**
 * What a card shows while its content loads: skeletons the size of the rows to come, so nothing
 * jumps when the data arrives, and after 10 seconds a line saying it is taking longer. Put it where
 * the content goes, in the same card.
 *
 * @example
 * <Card padding="none">{lists.isPending ? <LoadingState label="Loading lists" rows={4} slowMessage="This is taking longer than usual." /> : <ListRows />}</Card>
 */
export function LoadingState({ label, rows = 3, slowMessage, className }: LoadingStateProps) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSlow(true);
    }, SLOW_LOADING_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn("flex flex-col gap-2 p-4", className)}
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          data-slot="skeleton"
          aria-hidden="true"
          className="h-row rounded-sm bg-muted"
        />
      ))}
      {slow && slowMessage != null && (
        <p className="m-0 type-body-sm text-subtle-foreground">{slowMessage}</p>
      )}
    </div>
  );
}
