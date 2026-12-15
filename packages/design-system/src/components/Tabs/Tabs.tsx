import { motion } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Fragment, useId, useLayoutEffect, useRef } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { snappy, useMotionTransition } from "../../lib/motion.ts";

const tabClasses = cn(
  // At least 44px wide too, so a short label ("Files") is still a whole touch target. The strip
  // scrolls, so the focus ring is drawn inside.
  "relative -mb-px inline-flex h-control-md min-w-control-md flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xs border-0 bg-transparent p-0 focus-ring-inset",
  "type-label text-subtle-foreground no-underline transition-colors duration-fast ease-out hover:text-foreground",
  interactive,
);

const activeTabClasses = "font-semibold text-foreground";

/** One tab of Tabs. */
export interface TabItem {
  value: string;
  label: React.ReactNode;
  /** A small count after the label, such as pending invitations. */
  count?: number;
  /** With it the tab is a link to a route (all tabs then should have one): see Tabs. */
  href?: string;
  /** Shown, but not selectable. */
  disabled?: boolean;
}

/** What `renderLink` gets for a link tab: spread it on the router's link. */
export interface TabLinkProps {
  href: string;
  className: string;
  "aria-current": "page" | undefined;
  children: React.ReactNode;
}

export interface TabsProps {
  /**
   * The tabs: plain strings (value and label alike) or `{ value, label, count, href, disabled }`.
   * @defaultValue []
   */
  tabs?: (string | TabItem)[];
  /** The selected tab's value; for link tabs, the current route's tab. */
  value?: string;
  /** Called with the value of the in-page tab the user selects. Link tabs navigate instead: derive `value` from the route. */
  onChange?: (value: string) => void;
  /**
   * Base id for the tabs and their panels: with it, each tab controls the TabPanel given the same
   * `tabsId` and its value (`aria-controls`). Without it the tabs get generated ids and no `aria-controls`.
   */
  id?: string;
  /** Names the tab list, or the link tabs' navigation landmark, such as "Settings sections". */
  "aria-label"?: string;
  /**
   * Renders a link tab with the app's router link instead of a plain `<a>`; spread the props it
   * gets (map `href` to the router's prop).
   */
  renderLink?: (props: TabLinkProps) => React.ReactNode;
  className?: string;
}

function tabIds(base: string, value: string) {
  // A value may hold spaces ("Sign-in providers"), which an id can't.
  const slug = value.replaceAll(/[^\w-]/g, "-");
  return { tab: `${base}-tab-${slug}`, panel: `${base}-panel-${slug}` };
}

function normalize(tab: string | TabItem): TabItem {
  return typeof tab === "string" ? { value: tab, label: tab } : tab;
}

/**
 * Scrolls the strip, never the page, so its active tab is in view: on a phone, Settings' seventh
 * tab would otherwise sit off-screen. Centred, so the tabs either side show there is more to
 * scroll to; a tab already in view stays where it is.
 */
function scrollTabIntoView(indicator: HTMLElement) {
  const strip = indicator.closest<HTMLElement>('[data-slot="tab-strip"]');
  const tab = indicator.closest('[data-slot="tab-strip"] > *');
  if (strip == null || tab == null) return;
  const stripBox = strip.getBoundingClientRect();
  const tabBox = tab.getBoundingClientRect();
  if (tabBox.left >= stripBox.left && tabBox.right <= stripBox.right) return;
  const tabLeft = tabBox.left - stripBox.left + strip.scrollLeft;
  strip.scrollLeft = tabLeft - (stripBox.width - tabBox.width) / 2;
}

/**
 * The 2px `indicator` line under the active tab. One per strip, by `layoutId`, so it slides to
 * the tab chosen next on `snappy` (spec.md › Interaction states); at once under reduced motion.
 * Each active tab mounts its own, which then brings that tab into view.
 */
function ActiveIndicator({ layoutId }: { readonly layoutId: string }) {
  const transition = useMotionTransition(snappy);
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current != null) scrollTabIntoView(ref.current);
  }, []);
  return (
    <motion.span
      ref={ref}
      layoutId={layoutId}
      transition={transition}
      aria-hidden
      data-slot="tab-indicator"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-indicator"
    />
  );
}

function TabLabel({
  item,
  indicator,
}: {
  readonly item: TabItem;
  readonly indicator: string | undefined;
}) {
  return (
    <>
      {item.label}
      {item.count != null && (
        <span className="rounded-full border border-solid border-border bg-muted px-1.25 py-0.5 type-overline text-muted-foreground tabular-nums">
          {item.count}
        </span>
      )}
      {indicator !== undefined && <ActiveIndicator layoutId={indicator} />}
    </>
  );
}

function defaultLink({ children, ...props }: TabLinkProps) {
  return <a {...props}>{children}</a>;
}

/**
 * The tab strip under a PageHeader: an ember line marks the active tab and slides to the next.
 *
 * Two kinds, chosen by the items:
 * - **In-page tabs** (no `href`): Radix Tabs, a WAI-ARIA `tablist` of `tab` buttons. Tab reaches
 *   the selected tab; the arrow keys, Home and End move between tabs and select them. Put each panel in a
 *   `TabPanel` with the same `tabsId` (and give Tabs that `id`).
 * - **Link tabs** (every item has an `href`): a `nav` of links, the current one `aria-current="page"`,
 *   for sections that are routes (`/settings/profile`, `/settings/sessions`). Pass `renderLink` to
 *   use the router's link.
 *
 * @example
 * <Tabs id="admin-settings" aria-label="Settings sections" tabs={["General", "Security"]} value={tab} onChange={setTab} />
 * <TabPanel tabsId="admin-settings" value="Security">…</TabPanel>
 *
 * <Tabs aria-label="Account" value="sessions" renderLink={({ href, ...rest }) => <Link to={href} {...rest} />}
 *   tabs={[{ value: "profile", label: "Profile", href: "/settings/profile" }, { value: "sessions", label: "Sessions", href: "/settings/sessions" }]} />
 */
export function Tabs({
  tabs = [],
  value,
  onChange,
  id,
  "aria-label": ariaLabel,
  renderLink = defaultLink,
  className,
}: TabsProps) {
  const generatedId = useId();
  const base = id ?? generatedId;
  const indicator = `${base}-indicator`;
  const items = tabs.map(normalize);
  const stripClasses = cn(
    "flex gap-5 overflow-x-auto overflow-y-hidden border-b border-solid border-border",
    className,
  );

  if (items.length > 0 && items.every((item) => item.href != null)) {
    return (
      <nav data-slot="tab-strip" aria-label={ariaLabel} className={stripClasses}>
        {items.map((item) => {
          const active = item.value === value;
          return (
            <Fragment key={item.value}>
              {renderLink({
                href: item.href ?? "",
                "aria-current": active ? "page" : undefined,
                className: cn(tabClasses, active && activeTabClasses),
                children: <TabLabel item={item} indicator={active ? indicator : undefined} />,
              })}
            </Fragment>
          );
        })}
      </nav>
    );
  }

  const selected = items.find((item) => item.value === value && !item.disabled);

  return (
    // The root and the list are one element: the tab panels are TabPanels elsewhere on the page.
    <TabsPrimitive.Root
      asChild
      // Always controlled: without a `value` no tab is selected, and a click only calls onChange.
      value={selected?.value ?? ""}
      onValueChange={(next) => onChange?.(next)}
    >
      <TabsPrimitive.List data-slot="tab-strip" aria-label={ariaLabel} className={stripClasses}>
        {items.map((item) => {
          const active = item === selected;
          const ids = tabIds(base, item.value);
          return (
            <TabsPrimitive.Trigger
              key={item.value}
              value={item.value}
              // Our ids, not Radix's, so a TabPanel outside the Root can name its tab.
              id={ids.tab}
              aria-controls={id != null ? ids.panel : undefined}
              disabled={item.disabled}
              className={cn(tabClasses, active && activeTabClasses)}
            >
              <TabLabel item={item} indicator={active ? indicator : undefined} />
            </TabsPrimitive.Trigger>
          );
        })}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}

export interface TabPanelProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "id" | "role"> {
  /** The `id` given to the Tabs this panel belongs to. */
  tabsId: string;
  /** The value of the tab that shows this panel. */
  value: string;
  children?: React.ReactNode;
}

/**
 * The content of one in-page tab: a `tabpanel` labelled by its tab. Render only the selected tab's
 * panel. A plain element rather than Radix's Tabs.Content, which must sit inside the tab strip's
 * root: a panel usually sits apart from its tabs (under a PageHeader's).
 */
export function TabPanel({ tabsId, value, children, ...rest }: TabPanelProps) {
  const ids = tabIds(tabsId, value);
  return (
    // Focusable, so keyboard users reach a panel with no focusable content first (WAI-ARIA tabs pattern).
    <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} tabIndex={0} {...rest}>
      {children}
    </div>
  );
}
