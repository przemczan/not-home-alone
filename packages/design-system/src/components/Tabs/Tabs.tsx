import { motion } from "motion/react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Fragment, useId, useLayoutEffect, useRef } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { CountPill } from "../../lib/count-pill.tsx";
import { snappy, useMotionTransition } from "../../lib/motion.ts";
import { Icon } from "../Icon/index.ts";
import { Menu, type MenuItem } from "../Menu/index.ts";
import { fittingTabs } from "./fitting-tabs.ts";
import { useTabBarWidths } from "./use-tab-bar-widths.ts";

const tabClasses = cn(
  // At least 44px wide too, so a short label ("Files") is still a whole touch target. The page
  // header's tab bar clips, so the focus ring is drawn inside.
  "relative -mb-px inline-flex h-control-md min-w-control-md flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xs border-0 bg-transparent p-0 focus-ring-inset",
  "type-label text-subtle-foreground no-underline transition-colors duration-fast ease-out hover:text-foreground",
  interactive,
);

const stripClasses = "flex gap-5 border-b border-solid border-border";

/** The menu's width under More, in px. */
const MENU_WIDTH = 240;

const activeTabClasses = "font-semibold text-foreground";

/** One tab of Tabs. */
export interface TabItem {
  value: string;
  label: React.ReactNode;
  /** Before the label: a 16px Icon or a smaller mark, such as a folder's colour. */
  icon?: React.ReactNode;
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
   * The tabs: plain strings (value and label alike) or `{ value, label, icon, count, href, disabled }`.
   * @defaultValue []
   */
  tabs?: (string | TabItem)[];
  /** The selected tab's value; for link tabs, the current route's tab. */
  value?: string | undefined;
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
  /**
   * The button at the end of the bar when some tabs don't fit, which opens a menu of the rest.
   * @defaultValue "More"
   */
  moreLabel?: string;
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
 * The 2px `indicator` line under the active tab. One per strip, by `layoutId`, so it slides to
 * the tab chosen next, or to More, on `snappy` (spec.md › Interaction states); at once under
 * reduced motion.
 */
function ActiveIndicator({ layoutId }: { readonly layoutId: string }) {
  const transition = useMotionTransition(snappy);
  return (
    <motion.span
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
  readonly indicator?: string | undefined;
}) {
  return (
    <>
      {item.icon}
      {item.label}
      {item.count != null && <CountPill>{item.count}</CountPill>}
      {indicator !== undefined && <ActiveIndicator layoutId={indicator} />}
    </>
  );
}

/** The More button's classes: a tab that can shrink, down to its 44px, as its name is cut. */
const moreClasses = cn(tabClasses, "group flex-initial aria-expanded:text-foreground");

/** The More button's content: "More", or the current tab's icon and name when it is inside. */
function MoreLabel({
  current,
  nameId,
  moreLabel,
}: {
  readonly current: TabItem | undefined;
  readonly nameId?: string | undefined;
  readonly moreLabel: string;
}) {
  return (
    <>
      {current?.icon}
      <span id={nameId} className="max-w-40 min-w-0 truncate">
        {current === undefined ? moreLabel : current.label}
      </span>
      {current !== undefined && <span className="sr-only">, {moreLabel}</span>}
      <Icon
        name="chevron-down"
        size={16}
        className="flex-none transition-transform duration-fast ease-out group-aria-expanded:rotate-180"
      />
    </>
  );
}

/**
 * Unseen copies of every tab, of More and of More naming each tab, in the selected weight, which
 * useTabBarWidths measures. Clipped, so they never widen the page.
 */
function MeasuringCopies({
  items,
  moreLabel,
  ref,
}: {
  readonly items: readonly TabItem[];
  readonly moreLabel: string;
  readonly ref: React.Ref<HTMLDivElement>;
}) {
  const copyClasses = cn(tabClasses, activeTabClasses);
  return (
    <div
      aria-hidden
      inert
      data-slot="tab-copies"
      className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
    >
      <div ref={ref} className="flex w-max">
        {items.map((item) => (
          <span key={item.value} className={copyClasses}>
            <TabLabel item={item} />
          </span>
        ))}
        <span className={copyClasses}>
          <MoreLabel current={undefined} moreLabel={moreLabel} />
        </span>
        {items.map((item) => (
          <span key={`more-${item.value}`} className={copyClasses}>
            <MoreLabel current={item} moreLabel={moreLabel} />
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Keeps focus in the bar as tabs move into and out of More: on the button after a choice from it,
 * or on the chosen tab if that now shows; and on whichever holds the current tab when the focused
 * one left the bar. `onChosen` is told each choice from More.
 */
function useFocusOnCurrent(
  barRef: React.RefObject<HTMLDivElement | null>,
  value: string | undefined,
  currentIndex: number,
) {
  const focusInside = useRef(false);
  const chosen = useRef<string>(undefined);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (bar === null) return;
    const active = document.activeElement;
    const unfocused = active === null || active === document.body;
    const arrived = chosen.current !== undefined && chosen.current === value;
    if (arrived) chosen.current = undefined;
    // A choice from More leaves focus in the closing menu or back on the button, until moved on.
    const stillHere = unfocused || bar.contains(active) || active.closest('[role="menu"]') !== null;
    if (!(focusInside.current && unfocused) && !(arrived && stillHere)) return;
    const tabs = bar.querySelectorAll<HTMLElement>('[data-slot="tab-strip"] :is(a, [role="tab"])');
    const more = bar.querySelector<HTMLElement>('[data-slot="tab-more"]');
    (tabs[currentIndex] ?? more)?.focus({ preventScroll: true });
  });

  return {
    onChosen: (next: string) => {
      chosen.current = next;
    },
    // React's own events: they bubble here from the menu's portal too, and React fires no blur for
    // a focused tab it removes, which is how the effect knows of it.
    focusEvents: {
      onFocus: (event: React.FocusEvent) => {
        focusInside.current = event.currentTarget.contains(event.target);
      },
      onBlur: (event: React.FocusEvent) => {
        focusInside.current = false;
        // Moved on before the choice arrived, or it opened in a new browser tab and never will.
        if (event.currentTarget.contains(event.target)) chosen.current = undefined;
      },
    },
  };
}

function defaultLink({ children, ...props }: TabLinkProps) {
  return <a {...props}>{children}</a>;
}

/**
 * The tab strip under a PageHeader: an ember line marks the active tab and slides to the next.
 * It never scrolls: it shows the tabs that fit its width, in order, and ends with a More button
 * whose menu lists the rest (decision 0019). While the current tab is inside, the button carries
 * its name and the line.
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
  moreLabel = "More",
  className,
}: TabsProps) {
  const generatedId = useId();
  const base = id ?? generatedId;
  const indicator = `${base}-indicator`;
  const items = tabs.map(normalize);
  const asLinks = items.length > 0 && items.every((item) => item.href != null);
  const currentIndex = items.findIndex(
    (item) => item.value === value && (asLinks || item.disabled !== true),
  );
  const { barRef, copiesRef, widths } = useTabBarWidths(items.length);
  const { onChosen, focusEvents } = useFocusOnCurrent(barRef, value, currentIndex);
  const shown =
    widths === undefined ? items.length : Math.min(fittingTabs(widths, currentIndex), items.length);
  const visible = items.slice(0, shown);
  const inMore = items.slice(shown);
  const currentInMore = currentIndex >= shown ? items[currentIndex] : undefined;
  // From the first measure on, so the line starts where the current tab is, not slides there.
  const indicatorOf = (item: TabItem) =>
    widths !== undefined && item === items[currentIndex] ? indicator : undefined;

  const more = inMore.length > 0 && (
    <Menu
      className="min-w-control-md"
      width={MENU_WIDTH}
      renderLink={renderLink}
      items={moreItems(inMore, {
        asLinks,
        current: currentInMore,
        onSelect: (next) => {
          onChosen(next);
          if (!asLinks && next !== value) onChange?.(next);
        },
      })}
      trigger={
        <button
          type="button"
          data-slot="tab-more"
          aria-current={currentInMore === undefined ? undefined : "true"}
          className={cn(moreClasses, currentInMore !== undefined && activeTabClasses)}
        >
          <MoreLabel
            current={currentInMore}
            // The hidden tab's id, so its TabPanel is still labelled by what shows.
            nameId={
              currentInMore === undefined || asLinks
                ? undefined
                : tabIds(base, currentInMore.value).tab
            }
            moreLabel={moreLabel}
          />
          {currentInMore !== undefined && <ActiveIndicator layoutId={indicator} />}
        </button>
      }
    />
  );

  return (
    <div
      ref={barRef}
      data-slot="tabs"
      className={cn("relative min-w-0", className)}
      {...focusEvents}
    >
      <MeasuringCopies ref={copiesRef} items={items} moreLabel={moreLabel} />
      {asLinks ? (
        <nav data-slot="tab-strip" aria-label={ariaLabel} className={stripClasses}>
          {visible.map((item) => (
            <Fragment key={item.value}>
              {renderLink({
                href: item.href ?? "",
                "aria-current": item === items[currentIndex] ? "page" : undefined,
                className: cn(tabClasses, item === items[currentIndex] && activeTabClasses),
                children: <TabLabel item={item} indicator={indicatorOf(item)} />,
              })}
            </Fragment>
          ))}
          {more}
        </nav>
      ) : (
        <div data-slot="tab-strip" className={stripClasses}>
          {(visible.length > 0 || inMore.length === 0) && (
            // The root and the list are one element: the tab panels are TabPanels elsewhere on the page.
            <TabsPrimitive.Root
              asChild
              // Always controlled: without a `value` no tab is selected, and a click only calls onChange.
              value={items[currentIndex]?.value ?? ""}
              onValueChange={(next) => onChange?.(next)}
              // With the selected tab inside More, tabbing through the bar must not select another.
              activationMode={currentInMore === undefined ? "automatic" : "manual"}
            >
              <TabsPrimitive.List aria-label={ariaLabel} className="flex flex-none gap-5">
                {visible.map((item) => {
                  const ids = tabIds(base, item.value);
                  return (
                    <TabsPrimitive.Trigger
                      key={item.value}
                      value={item.value}
                      // Our ids, not Radix's, so a TabPanel outside the Root can name its tab.
                      id={ids.tab}
                      aria-controls={id != null ? ids.panel : undefined}
                      disabled={item.disabled}
                      className={cn(tabClasses, item === items[currentIndex] && activeTabClasses)}
                    >
                      <TabLabel item={item} indicator={indicatorOf(item)} />
                    </TabsPrimitive.Trigger>
                  );
                })}
              </TabsPrimitive.List>
            </TabsPrimitive.Root>
          )}
          {more}
        </div>
      )}
    </div>
  );
}

/** More's entries: links for link tabs, else one choice of a group; names in line after the icons. */
function moreItems(
  inMore: readonly TabItem[],
  {
    asLinks,
    current,
    onSelect,
  }: {
    readonly asLinks: boolean;
    readonly current: TabItem | undefined;
    readonly onSelect: (value: string) => void;
  },
): MenuItem[] {
  const withIcons = inMore.some((item) => item.icon != null);
  return inMore.map((item) => ({
    label: item.label,
    truncate: true,
    ...(withIcons && {
      icon: <span className="grid w-4 place-items-center">{item.icon}</span>,
    }),
    ...(item.count != null && { count: item.count }),
    ...(item.disabled === true && { disabled: true }),
    ...(asLinks
      ? { href: item.href ?? "", current: item === current }
      : { checked: item === current }),
    onSelect: () => {
      onSelect(item.value);
    },
  }));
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
