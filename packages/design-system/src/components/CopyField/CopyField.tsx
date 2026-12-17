import { useEffect, useId, useState } from "react";
import { cn } from "../../lib/cn.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";

/** How long the copy button shows its check mark, in ms. */
const COPIED_FOR = 1500;

export type CopyOutcome = "copied" | "failed";

/** The field's own words, for a screen in another language; `name` is the label in lower case. */
export interface CopyFieldMessages {
  /** The copy button's name. */
  copy: (name: string) => string;
  /** The button's name, and what screen readers hear, just after a copy. */
  copied: string;
  /** Shown under the box when the clipboard refused the copy; null when the screen says so itself, such as in an Alert. */
  failed: ((name: string) => string) | null;
}

const englishMessages: CopyFieldMessages = {
  copy: (name) => `Copy ${name}`,
  copied: "Copied",
  failed: (name) => `Copying did not work. Select the ${name} and copy it by hand.`,
};

export interface CopyFieldProps {
  /** The text shown and copied, as text: a command, a link, a code. */
  value: string;
  /** The visible label above the box; it also names the copy button ("Copy command"). */
  label?: string;
  /**
   * What the copy button names when there is no `label`.
   * @defaultValue "text"
   */
  what?: string;
  /** Called after each copy attempt: `copied`, or `failed` when the clipboard refused it. */
  onCopy?: (outcome: CopyOutcome) => void;
  /**
   * The field's own words in the screen's language.
   * @defaultValue English
   */
  messages?: CopyFieldMessages;
  /** Classes for the wrapper. */
  className?: string;
}

/**
 * A read-only value in Geist Mono with a copy button, for a command to run or a link to share. The
 * value wraps anywhere and stays selectable, so it can be copied by hand when the clipboard is
 * refused; the field then says so. A screen may add a Toast through `onCopy`.
 *
 * @example
 * <CopyField label="Command" value="npx create-vite@latest my-app" onCopy={(outcome) => …} />
 */
export function CopyField({
  value,
  label,
  what = "text",
  onCopy,
  messages = englishMessages,
  className,
}: CopyFieldProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const [outcome, setOutcome] = useState<CopyOutcome | null>(null);
  const name = (label ?? what).toLowerCase();

  useEffect(() => {
    if (outcome !== "copied") return undefined;
    const timer = setTimeout(() => setOutcome(null), COPIED_FOR);
    return () => clearTimeout(timer);
  }, [outcome]);

  const copy = async () => {
    let result: CopyOutcome;
    try {
      await navigator.clipboard.writeText(value);
      result = "copied";
    } catch {
      result = "failed";
    }
    setOutcome(result);
    onCopy?.(result);
  };

  return (
    <fieldset
      aria-labelledby={label != null ? labelId : undefined}
      // Relative, so the screen-reader-only outcome (absolute) stays inside the field, not far
      // below a page whose scrolling area has no positioned ancestor.
      className={cn("relative m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0", className)}
    >
      {label != null && (
        <span id={labelId} className="type-label text-foreground">
          {label}
        </span>
      )}
      <div className="flex min-h-control-md min-w-0 items-start gap-2 rounded-md border border-solid border-border bg-muted py-1 pr-1 pl-3">
        <code className="min-w-0 flex-1 py-1.5 type-mono wrap-anywhere whitespace-pre-wrap text-foreground">
          {value}
        </code>
        {/* A 32px button inside the box, with a 44px hit area. */}
        <IconButton
          label={outcome === "copied" ? messages.copied : messages.copy(name)}
          icon={<Icon name={outcome === "copied" ? "check" : "copy"} size={14} />}
          className={cn(
            "relative hit-area size-8 rounded-sm",
            outcome === "copied" && "text-success",
          )}
          onClick={() => void copy()}
        />
      </div>
      <output
        className={cn(outcome === "failed" ? "type-caption text-destructive-text" : "sr-only")}
      >
        {outcome === "copied"
          ? messages.copied
          : outcome === "failed" && messages.failed !== null
            ? messages.failed(name)
            : ""}
      </output>
    </fieldset>
  );
}
