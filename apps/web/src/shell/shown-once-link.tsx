import {
  Button,
  Dialog,
  Drawer,
  Icon,
  breakpointQueries,
  cn,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** How long Copy shows "Copied" with its tick, in ms. */
const COPIED_FOR = 2000;

type CopyState = "idle" | "copied" | "failed";

/**
 * A dialog for something shown only this once, such as a link just made: a Dialog from 768px, a
 * bottom sheet on phones. Neither has a close button, and neither a click outside, Escape nor a
 * drag closes it (without `onClose` the design-system Dialog and Drawer can't be dismissed): only
 * Done does, so what it shows isn't lost by accident.
 */
export function ShownOnceDialog({
  title,
  doneLabel,
  onDone,
  children,
}: {
  readonly title: ReactNode;
  readonly doneLabel: string;
  readonly onDone: () => void;
  readonly children: ReactNode;
}) {
  const wide = useMediaQuery(breakpointQueries.md);
  const done = (
    <Button variant="secondary" fullWidth={!wide} onClick={onDone}>
      {doneLabel}
    </Button>
  );
  return wide ? (
    <Dialog title={title} width={560} actions={done}>
      {children}
    </Dialog>
  ) : (
    <Drawer title={title} placement="bottom" footer={done}>
      {children}
    </Drawer>
  );
}

/** The words of a ShownOnceLink, in the screen's language. */
export interface ShownOnceLinkMessages {
  /** The label above the link; it names the link for a screen reader when `hideLabel` hides it. */
  readonly label: string;
  readonly copy: string;
  readonly copied: string;
  /** Under the link when the clipboard refused the copy, which leaves the link selected. */
  readonly copyFailed: string;
}

/**
 * A link to copy and hand over: the link in a box that wraps anywhere, and Copy, which says
 * "Copied" with a tick for a moment. When the clipboard refuses, the link is selected, so a
 * long-press or Ctrl+C copies it by hand, and the failure shows under it. Key it by the link, so a
 * failure never shows against the next one.
 */
export function ShownOnceLink({
  url,
  messages,
  actions,
  hideLabel = false,
}: {
  readonly url: string;
  readonly messages: ShownOnceLinkMessages;
  /** More buttons beside Copy, such as "Add to calendar"; on a phone they share the row half and half. */
  readonly actions?: ReactNode;
  /** Hides the label from sight, for a dialog whose title already says what the link is. */
  readonly hideLabel?: boolean;
}) {
  const wide = useMediaQuery(breakpointQueries.md);
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const box = useRef<HTMLDivElement>(null);
  const [copy, setCopy] = useState<CopyState>("idle");

  useEffect(() => {
    if (copy !== "copied") return undefined;
    const timer = setTimeout(() => {
      setCopy("idle");
    }, COPIED_FOR);
    return () => {
      clearTimeout(timer);
    };
  }, [copy]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("copied");
    } catch {
      setCopy("failed");
      if (box.current !== null) window.getSelection()?.selectAllChildren(box.current);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <span id={labelId} className={hideLabel ? "sr-only" : "type-label text-foreground"}>
          {messages.label}
        </span>
        {/* Focusable, so a keyboard can reach and select it; wraps anywhere, as a link has no spaces. */}
        <div
          ref={box}
          role="textbox"
          aria-readonly="true"
          aria-labelledby={labelId}
          aria-describedby={copy === "failed" ? errorId : undefined}
          tabIndex={0}
          className="min-h-control-md rounded-md border border-solid border-input bg-muted px-3 py-2.5 type-mono wrap-anywhere text-foreground outline-none select-all focus:border-ring focus:shadow-halo"
        >
          {url}
        </div>
        {copy === "failed" ? (
          <p
            id={errorId}
            className="m-0 flex items-start gap-1.5 type-body-sm text-destructive-text"
          >
            <Icon name="circle-alert" size={16} className="mt-px" />
            {messages.copyFailed}
          </p>
        ) : null}
      </div>
      <div
        className={cn(
          "gap-2",
          wide ? "flex flex-wrap" : actions === undefined ? "grid" : "grid grid-cols-2",
        )}
      >
        <Button
          iconLeft={<Icon name={copy === "copied" ? "check" : "copy"} size={14} />}
          className={cn(
            copy === "copied" &&
              "bg-success-subtle text-success-foreground enabled:hover:bg-success-subtle enabled:active:bg-success-subtle",
          )}
          onClick={() => void copyLink()}
        >
          {copy === "copied" ? messages.copied : messages.copy}
        </Button>
        {actions}
      </div>
      {/* Says the copy worked to a screen reader, politely; the button's new name alone isn't announced. */}
      <span role="status" className="sr-only">
        {copy === "copied" ? messages.copied : ""}
      </span>
    </div>
  );
}
