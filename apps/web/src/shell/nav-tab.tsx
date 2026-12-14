import { cn, Icon, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";

/** The tab's look: a 44px-plus column of icon over a 14px label, in the accent while active. */
export function navTabClassName(active: boolean): string {
  return cn(
    "relative flex h-full min-h-control-md w-full flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1 type-label no-underline",
    "cursor-pointer transition-colors duration-fast ease-out focus-visible:shadow-focus",
    active
      ? "font-semibold text-indicator hover:text-indicator"
      : "text-muted-foreground hover:text-foreground",
  );
}

interface NavTabContentProps {
  readonly icon: IconName;
  readonly label: string;
  /** The badge slot, at the icon's top right. */
  readonly badge?: ReactNode;
}

/**
 * What a bottom bar tab shows: its icon with the badge slot, over its label. The label comes first
 * in the DOM, so the tab reads "Chat, 3 unread"; `order-first` puts the icon back on top.
 */
export function NavTabContent({ icon, label, badge }: NavTabContentProps) {
  return (
    <>
      <span className="max-w-full truncate">{label}</span>
      <span className="relative order-first grid">
        <Icon name={icon} size={20} />
        <span className="absolute -top-1.5 left-3.5 flex">{badge}</span>
      </span>
    </>
  );
}
