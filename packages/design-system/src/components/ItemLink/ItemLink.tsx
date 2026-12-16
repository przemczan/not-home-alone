import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { Icon, type IconName } from "../Icon/index.ts";

/** Whether the member may open the linked item, or why not. */
export type ItemLinkState = "available" | "switched-off" | "not-available";

/** ItemLink's words, for the screen's language. */
export interface ItemLinkLabels {
  /** Shown in place of a link into a module that is switched off, for the module's name. */
  switchedOff: (moduleName: string) => string;
  /** Shown in place of a link the member can't open. */
  notAvailable: string;
  /** The title of an item that has none. */
  untitled: string;
}

export const englishItemLinkLabels: ItemLinkLabels = {
  switchedOff: (moduleName) => `${moduleName} is switched off`,
  notAvailable: "Not available",
  untitled: "Untitled",
};

/** What `renderLink` gets: spread it on the router's link. */
export interface ItemLinkRenderProps {
  href: string;
  className: string;
  children: React.ReactNode;
}

export interface ItemLinkProps {
  /** `available` is a link; the other two are plain text that says why there is none. */
  state: ItemLinkState;
  /** The item's title, as it is now; shown only when `available`. Empty shows "Untitled". */
  title?: string;
  /** The item's module's name, such as "Notes": the chip's caption. */
  moduleName: string;
  /** Where the link goes; an `available` link needs it. */
  href?: string;
  /** The tile's icon. @defaultValue "link" */
  icon?: IconName;
  className?: string;
  /**
   * Renders the link with the app's router link instead of a plain `<a>`; spread the props it
   * gets (map `href` to the router's prop).
   */
  renderLink?: (props: ItemLinkRenderProps) => React.ReactNode;
  /** @defaultValue englishItemLinkLabels */
  labels?: Partial<ItemLinkLabels>;
}

function defaultLink({ children, ...props }: ItemLinkRenderProps) {
  return <a {...props}>{children}</a>;
}

/**
 * A link to another module's item, as a chip: an icon tile, the item's title, its module's name
 * and a chevron, the whole chip one link. A link the member can't open (its module switched off,
 * or the item gone or private) is muted, dashed text instead: no title, nothing to focus.
 *
 * @example
 * <ItemLink state="available" title="Pasta night" moduleName="Notes" href="/notes/42"
 *   renderLink={({ href, ...rest }) => <Link to={href} {...rest} />} />
 * <ItemLink state="switched-off" moduleName="Notes" />
 */
export function ItemLink({
  state,
  title,
  moduleName,
  href,
  icon = "link",
  className,
  renderLink = defaultLink,
  labels,
}: ItemLinkProps) {
  const words = { ...englishItemLinkLabels, ...labels };
  if (state !== "available" || href === undefined) {
    const switchedOff = state === "switched-off";
    return (
      <span
        data-slot="item-link"
        data-state={state === "available" ? "not-available" : state}
        className={cn(
          "inline-flex min-h-control-md max-w-full min-w-0 items-center gap-2 rounded-lg border border-dashed border-border-strong bg-transparent px-3 py-2 type-body-sm text-subtle-foreground whitespace-normal",
          className,
        )}
      >
        <Icon name={switchedOff ? "power" : "lock"} size={16} />
        <span className="min-w-0">
          {switchedOff ? words.switchedOff(moduleName) : words.notAvailable}
        </span>
      </span>
    );
  }
  const shownTitle = title === undefined || title.trim() === "" ? words.untitled : title;
  return renderLink({
    href,
    className: cn(
      "flex min-h-control-md max-w-full min-w-0 items-center gap-2.5 rounded-lg border border-solid border-border bg-card px-3 py-2 text-foreground no-underline",
      "whitespace-normal transition-colors duration-fast ease-out hover:border-border-strong hover:bg-accent",
      interactive,
      className,
    ),
    children: (
      <>
        <span className="grid size-8 flex-none place-items-center rounded-sm bg-muted text-muted-foreground">
          <Icon name={icon} size={16} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate type-body-sm font-medium">{shownTitle}</span>
          <span className="truncate type-caption text-subtle-foreground">{moduleName}</span>
        </span>
        <span className="flex-none text-subtle-foreground">
          <Icon name="chevron-right" size={16} />
        </span>
      </>
    ),
  });
}
