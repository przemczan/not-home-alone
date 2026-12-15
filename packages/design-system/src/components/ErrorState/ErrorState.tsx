import type * as React from "react";
import { Alert } from "../Alert/index.ts";
import { Button } from "../Button/index.ts";

export interface ErrorStateProps {
  /** What failed: "The lists didn't load." */
  title: React.ReactNode;
  /** What to do about it, in a sentence. */
  description?: React.ReactNode;
  /** Loads the content again; with it the alert has a "Try again" button. */
  onRetry?: () => void;
  /** The retry button's label in the screen's language: "Try again". */
  retryLabel?: string;
  /** True while the retry runs: the button shows a spinner. */
  retrying?: boolean;
  className?: string;
}

/**
 * What a card shows when its content failed to load: a danger Alert saying what failed and what to
 * do, with "Try again". Put it where the content goes, in the same card.
 *
 * @example
 * <ErrorState title="The lists didn't load." description="Check the connection and try again." onRetry={() => void lists.refetch()} retryLabel="Try again" />
 */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel,
  retrying = false,
  className,
}: ErrorStateProps) {
  return (
    <Alert
      tone="danger"
      title={title}
      action={
        onRetry !== undefined && retryLabel !== undefined ? (
          <Button variant="secondary" loading={retrying} onClick={onRetry}>
            {retryLabel}
          </Button>
        ) : undefined
      }
      {...(className === undefined ? {} : { className })}
    >
      {description}
    </Alert>
  );
}
