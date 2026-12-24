import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { Icon } from "../Icon/index.ts";
import type { IconName } from "../Icon/index.ts";

export interface SidebarItem {
  /** Unique id: compared with `activeId` and passed to `onSelect`. */
  id: string;
  label: string;
  /** Lucide icon name, one of the curated `icons`. */
  icon?: IconName;
  /** A count shown as a mono chip, such as the number of users. */
  badge?: React.ReactNode;
  /** With it the item is a link (`aria-current="page"` when active); without it, a button. */
  href?: string;
}

export interface SidebarSection {
  /** A small overline heading above the section's items; hidden while collapsed. */
  title?: string;
  items: SidebarItem[];
}

export interface SidebarProps {
  /** The top strip, as tall as the Topbar: usually the Logo; outside the navigation landmark. */
  header?: React.ReactNode;
  /** The navigation, in groups. */
  sections?: SidebarSection[];
  /**
   * Navigation items that stay at the bottom, just above the footer, while the sections scroll:
   * usually Settings.
   */
  bottomItems?: SidebarItem[];
  /** The id of the current page's item. */
  activeId?: string;
  /**
   * Called with an item's id and the click when it is chosen. Links navigate as well, unless the
   * caller prevents the click's default, such as to navigate inside a single-page app.
   */
  onSelect?: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  /**
   * The navigation's accessible name.
   * @defaultValue "Main"
   */
  label?: string;
  /** The bottom strip: usually the signed-in user's menu; outside the navigation landmark. */
  footer?: React.ReactNode;
  /**
   * Icons only, 56px wide; each item is then named by its label.
   * @defaultValue false
   */
  collapsed?: boolean;
  className?: string;
}

const itemVariants = cva(
  [
    "flex h-control-md w-full items-center gap-2.5 rounded-md border-0 text-left type-label no-underline",
    "transition-colors duration-fast ease-out focus-ring-inset",
    interactive,
  ],
  {
    variants: {
      active: {
        true: "bg-sidebar-accent text-sidebar-accent-foreground hover:text-sidebar-accent-foreground",
        false:
          "bg-transparent text-sidebar-foreground hover:bg-accent hover:text-sidebar-foreground",
      },
      collapsed: {
        true: "justify-center p-0",
        false: "justify-start px-2.5",
      },
    },
  },
);

interface SidebarNavItemProps {
  readonly item: SidebarItem;
  readonly active: boolean;
  readonly collapsed: boolean;
  readonly onSelect?: ((id: string, event: React.MouseEvent<HTMLElement>) => void) | undefined;
}

/** One navigation entry: a link when it has an `href`, else a button. */
function SidebarNavItem({ item, active, collapsed, onSelect }: SidebarNavItemProps) {
  const shared = {
    "aria-current": active ? ("page" as const) : undefined,
    "aria-label": collapsed ? item.label : undefined,
    title: collapsed ? item.label : undefined,
    onClick: (event: React.MouseEvent<HTMLElement>) => onSelect?.(item.id, event),
    className: itemVariants({ active, collapsed }),
  };
  const content = (
    <>
      {item.icon && (
        <span className={cn("grid", active && "text-indicator")}>
          <Icon name={item.icon} size={16} />
        </span>
      )}
      {!collapsed && (
        // type-label sets the size; the active weight goes on the text, as the font shorthand would override it.
        <span className={cn("min-w-0 flex-1 truncate", active && "font-semibold")}>
          {item.label}
        </span>
      )}
      {!collapsed && item.badge != null && (
        <span
          className={cn(
            "rounded-full border border-solid border-border px-1.5 py-0.75 type-overline text-muted-foreground",
            active ? "bg-card" : "bg-muted",
          )}
        >
          {item.badge}
        </span>
      )}
    </>
  );
  return item.href != null ? (
    <a href={item.href} {...shared}>
      {content}
    </a>
  ) : (
    <button type="button" {...shared}>
      {content}
    </button>
  );
}

interface SidebarNavListProps extends Pick<SidebarProps, "activeId" | "onSelect"> {
  readonly items: readonly SidebarItem[];
  readonly label?: string | undefined;
  readonly collapsed: boolean;
}

function SidebarNavList({ items, label, activeId, collapsed, onSelect }: SidebarNavListProps) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-0.5 p-0">
      {items.map((item) => (
        <li key={item.id}>
          <SidebarNavItem
            item={item}
            active={item.id === activeId}
            collapsed={collapsed}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * The app's navigation rail: a header with the logo, grouped items, items kept at the bottom, a
 * footer with the user. 240px wide, 56px collapsed; the active item gets a tinted fill and an
 * ember icon.
 *
 * @example
 * <Sidebar
 *   header={<Logo />}
 *   activeId="users"
 *   onSelect={go}
 *   sections={[
 *     { items: [{ id: "overview", label: "Overview", icon: "layout-dashboard", href: "/" }] },
 *     { title: "Manage", items: [{ id: "users", label: "Users", icon: "users", badge: 1284, href: "/users" }] },
 *   ]}
 *   bottomItems={[{ id: "settings", label: "Settings", icon: "settings", href: "/settings" }]}
 *   footer={<UserChip />}
 * />
 */
export function Sidebar({
  header,
  sections = [],
  bottomItems = [],
  activeId,
  onSelect,
  footer,
  label = "Main",
  collapsed = false,
  className,
}: SidebarProps) {
  // Collapsed, 56px less 2 × 6px leaves each item the 44px touch target.
  const navPadding = collapsed ? "px-1.5" : "px-2.5";
  const listProps = {
    collapsed,
    ...(activeId === undefined ? {} : { activeId }),
    ...(onSelect === undefined ? {} : { onSelect }),
  };
  return (
    <div
      data-slot="sidebar"
      className={cn(
        "flex h-full flex-none flex-col overflow-hidden border-r border-solid border-border bg-sidebar transition-all duration-base ease-out",
        collapsed ? "w-sidebar-collapsed" : "w-sidebar",
        className,
      )}
    >
      {header != null && (
        <div
          className={cn(
            "flex h-topbar flex-none items-center border-b border-solid border-border",
            collapsed ? "justify-center" : "justify-start px-4",
          )}
        >
          {header}
        </div>
      )}
      {/* Only the items are the navigation landmark: the header and footer aren't destinations. */}
      <nav aria-label={label} className="flex min-h-0 flex-1 flex-col">
        <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto py-3", navPadding)}>
          {sections.map((section, index) => (
            <div key={index} className="flex flex-col">
              {section.title && !collapsed && (
                <div
                  aria-hidden="true"
                  className="px-2.5 pt-1 pb-1.5 type-overline text-subtle-foreground"
                >
                  {section.title}
                </div>
              )}
              <SidebarNavList items={section.items} label={section.title} {...listProps} />
            </div>
          ))}
        </div>
        {bottomItems.length > 0 && (
          <div className={cn("flex-none py-2.5", navPadding)}>
            <SidebarNavList items={bottomItems} {...listProps} />
          </div>
        )}
      </nav>
      {footer != null && (
        <div
          className={cn(
            "flex-none border-t border-solid border-border",
            collapsed ? "p-2" : "p-2.5",
          )}
        >
          {footer}
        </div>
      )}
    </div>
  );
}
