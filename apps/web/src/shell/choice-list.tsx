import { useId, type ReactNode } from "react";

/** The classes of each Checkbox or Switch in a ChoiceList. */
export const choiceClasses =
  "flex w-full border-b border-solid border-border px-4 py-3 last:border-b-0";

/** Checkboxes or switches in one bordered list, under a label that names the group. */
export function ChoiceList({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={hint === undefined ? undefined : hintId}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <span id={id} className="type-label text-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-col rounded-lg border border-solid border-border">
        {children}
      </div>
      {hint === undefined ? null : (
        <p id={hintId} className="m-0 type-caption text-subtle-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
