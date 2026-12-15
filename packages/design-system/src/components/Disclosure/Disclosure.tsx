import { Collapsible } from "radix-ui";
import { useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { Icon } from "../Icon/index.ts";

export interface DisclosureProps {
  /** The line that opens and closes it, such as "How to set this up". */
  title: React.ReactNode;
  /** What it shows while open. */
  children: React.ReactNode;
  /**
   * Whether it starts open; after that the person opens and closes it.
   * @defaultValue false
   */
  defaultOpen?: boolean;
  className?: string;
}

/**
 * A titled block that folds away: help or detail a form doesn't always need. A Radix
 * Collapsible: its title is a button with `aria-expanded`, which controls the content. The
 * content stays in the page while closed, only hidden, as a `<details>` keeps it, so form
 * fields in it keep their values and still submit.
 *
 * @example
 * <Disclosure title="How to set this up" defaultOpen>…</Disclosure>
 */
export function Disclosure({ title, children, defaultOpen = false, className }: DisclosureProps) {
  // Held here, as a force-mounted Content never hides itself.
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible.Root
      open={open}
      onOpenChange={setOpen}
      className={cn("rounded-lg border border-solid border-border bg-popover", className)}
    >
      <Collapsible.Trigger
        className={cn(
          "group flex min-h-control-md w-full items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2.5 text-left type-body-sm font-semibold text-foreground",
          // Open, the content sits flush under it, so its hover fill keeps square bottom corners.
          "transition-colors duration-fast ease-out hover:bg-accent aria-expanded:rounded-b-none",
          interactive,
        )}
      >
        <span className="grid text-subtle-foreground transition-transform duration-fast ease-out group-aria-expanded:rotate-90 motion-reduce:transition-none">
          <Icon name="chevron-right" size={14} />
        </span>
        {title}
      </Collapsible.Trigger>
      <Collapsible.Content
        forceMount
        hidden={!open}
        className="px-3 pb-3 type-body-sm text-muted-foreground"
      >
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
