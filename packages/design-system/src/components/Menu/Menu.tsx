import { cva } from "class-variance-authority";
import { AnimatePresence, motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import { isValidElement, useCallback, useRef, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { usePopoverContainer } from "../../lib/popover-container.ts";
import { popoverMotion, snappy, useMotionTransition } from "../../lib/motion.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
import { CountPill } from "../../lib/count-pill.tsx";
import { Icon } from "../Icon/index.ts";

/** The gap between the trigger and the menu, in px. */
const GAP = 4;

/** Kept this far from the viewport's edges, in px. */
const EDGE = 8;

// The panel's corner is 16px and its padding 4px, so an item's is 12px: concentric.
const panelClasses = [
  "z-dropdown w-(--nha-menu-w) max-w-(--radix-dropdown-menu-content-available-width) max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto",
  "origin-(--radix-dropdown-menu-content-transform-origin)",
  "rounded-lg border border-solid border-border bg-popover p-1 text-foreground shadow-md",
].join(" ");

// The highlight fill is the item's focus indicator, as an option's is in a Combobox, with no ring:
// Radix focuses an item as the pointer moves over it, and before the page's first click the
// browser takes that focus as `:focus-visible`, so a ring would follow the mouse.
const itemVariants = cva(
  [
    "group flex h-control-md w-full items-center gap-2 rounded-md px-2.5 text-left type-body-sm",
    "transition-colors duration-fast ease-out focus-visible:outline-none",
    interactive,
  ],
  {
    variants: {
      danger: {
        true: "text-destructive-text data-highlighted:bg-destructive-subtle",
        false: "text-foreground data-highlighted:bg-accent",
      },
    },
  },
);

export interface MenuItem {
  /** The item's text. */
  label?: React.ReactNode;
  /** A leading icon, usually `<Icon size={14} />`. */
  icon?: React.ReactNode;
  /** A keyboard hint shown at the right, such as `"⌘E"`; display only. */
  shortcut?: string;
  /** Destructive: danger-coloured text and hover. */
  danger?: boolean;
  /** Shown, but skipped by the arrow keys and not selectable. */
  disabled?: boolean;
  /**
   * Makes the item one choice of a group, such as a theme: a `menuitemradio`, checked while true,
   * with a check at the right. Left out, it is a plain `menuitem`.
   */
  checked?: boolean;
  /** Makes the item a link to a route, rendered by the menu's `renderLink`; a disabled item is never one. */
  href?: string;
  /** A link item to the page shown now: `aria-current="page"`, with a check at the right. */
  current?: boolean;
  /** A small count at the right, such as a folder's notes. */
  count?: number;
  /** Cuts a label too long for one line with an ellipsis, rather than wrapping it. */
  truncate?: boolean;
  /** Called when the item is chosen; the menu then closes. */
  onSelect?: () => void;
  /** Renders a separator instead of an item. */
  divider?: boolean;
  /** Renders a small group heading instead of an item. */
  heading?: string;
}

/** What `renderLink` gets for a link item: spread it on the router's link. */
export interface MenuLinkProps {
  href: string;
  className: string;
  "aria-current": "page" | undefined;
  children: React.ReactNode;
}

export interface MenuProps {
  /** The element that toggles the menu, usually an IconButton or a Button. */
  trigger: React.ReactNode;
  /** The menu's items, separators and headings, in order. */
  items?: MenuItem[];
  /**
   * Renders a link item with the app's router link instead of a plain `<a>`. It answers the link
   * itself, one element that takes the props and the ref the menu adds.
   */
  renderLink?: (props: MenuLinkProps) => React.ReactNode;
  /**
   * Which edge of the trigger the menu lines up with.
   * @defaultValue "end"
   */
  align?: "start" | "end";
  /**
   * The menu's width, in px.
   * @defaultValue 200
   */
  width?: number;
  /** Controls the open state; left out, the menu keeps its own. */
  open?: boolean;
  /** Called whenever the menu opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Classes for the wrapper around the trigger. */
  className?: string;
}

const isChecked = (item: MenuItem) => item.checked === true || item.current === true;

/** An item's content: its icon, label, count, check and shortcut. */
function ItemContent({
  item,
  alignsCounts,
}: {
  readonly item: MenuItem;
  /** Whether a count leaves the check's room free, in line with the checked item's count. */
  readonly alignsCounts: boolean;
}) {
  return (
    <>
      {item.icon != null && (
        <span
          aria-hidden="true"
          className={cn(
            "grid",
            !item.danger && "text-subtle-foreground group-data-highlighted:text-muted-foreground",
          )}
        >
          {item.icon}
        </span>
      )}
      <span className={cn("flex-1", item.truncate === true && "min-w-0 truncate")}>
        {item.label}
      </span>
      {item.count != null && <CountPill>{item.count}</CountPill>}
      {item.count != null && alignsCounts && !isChecked(item) && (
        <span aria-hidden="true" className="w-3.5 flex-none" />
      )}
      {isChecked(item) && (
        <span aria-hidden="true" className="grid text-indicator">
          <Icon name="check" size={14} />
        </span>
      )}
      {item.shortcut != null && (
        // type-caption sets the size; kbd keeps its mono family from the base styles.
        <span className="type-caption text-subtle-foreground group-data-highlighted:text-muted-foreground">
          <kbd>{item.shortcut}</kbd>
        </span>
      )}
    </>
  );
}

type Entry =
  | { readonly kind: "single"; readonly item: MenuItem; readonly index: number }
  | { readonly kind: "radio"; readonly items: { item: MenuItem; index: number }[] };

/** The items in order, each run of choices (`checked` given) gathered into one radio group. */
function entriesOf(items: readonly MenuItem[]): Entry[] {
  const entries: Entry[] = [];
  items.forEach((item, index) => {
    const isChoice = !item.divider && item.heading == null && item.checked !== undefined;
    const last = entries.at(-1);
    if (isChoice && last?.kind === "radio") last.items.push({ item, index });
    else if (isChoice) entries.push({ kind: "radio", items: [{ item, index }] });
    else entries.push({ kind: "single", item, index });
  });
  return entries;
}

function defaultLink({ children, ...props }: MenuLinkProps) {
  return <a {...props}>{children}</a>;
}

interface ItemRendering {
  readonly renderLink: (props: MenuLinkProps) => React.ReactNode;
  readonly alignsCounts: boolean;
}

function renderSingle(item: MenuItem, index: number, { renderLink, alignsCounts }: ItemRendering) {
  if (item.divider)
    return <DropdownMenu.Separator key={index} className="-mx-1 my-1 h-px bg-border" />;
  if (item.heading != null)
    return (
      <DropdownMenu.Label
        key={index}
        className="px-2.5 pt-1.5 pb-1 type-overline text-subtle-foreground"
      >
        {item.heading}
      </DropdownMenu.Label>
    );
  if (item.href != null && item.disabled !== true)
    return (
      // The item is the anchor itself, so a modified or middle click opens a new tab, and Enter
      // is the one click Radix makes of it.
      <DropdownMenu.Item key={index} asChild onSelect={() => item.onSelect?.()}>
        {renderLink({
          href: item.href,
          className: cn(itemVariants({ danger: item.danger ?? false }), "no-underline"),
          "aria-current": item.current === true ? "page" : undefined,
          children: <ItemContent item={item} alignsCounts={alignsCounts} />,
        })}
      </DropdownMenu.Item>
    );
  return (
    <DropdownMenu.Item
      key={index}
      disabled={item.disabled}
      className={itemVariants({ danger: item.danger ?? false })}
      onSelect={() => item.onSelect?.()}
    >
      <ItemContent item={item} alignsCounts={alignsCounts} />
    </DropdownMenu.Item>
  );
}

/**
 * A dropdown action menu: row "…" actions, the user menu, bulk actions. It is a Radix
 * DropdownMenu, a `role="menu"` of `menuitem`s portalled into the body (or the dialog it sits in) and placed by its trigger
 * (flipping above it where there's no room below): it opens on press, Enter, Space or ArrowDown,
 * the arrow keys move between items (wrapping, skipping disabled ones), Home and End jump, typing
 * jumps to an item, and Escape, a click outside or choosing an item closes it. Focus goes back to
 * the trigger, unless the chosen item moved it on. It fades and scales in from the trigger on
 * Motion's `snappy` spring. An item with an `href` is a real link.
 *
 * @example
 * <Menu
 *   trigger={<IconButton label="Actions" icon={<Icon name="more-horizontal" />} />}
 *   items={[{ label: "Edit", icon: <Icon name="pencil" size={14} /> }, { divider: true }, { label: "Delete", danger: true }]}
 * />
 */
export function Menu({
  trigger,
  items = [],
  renderLink = defaultLink,
  align = "end",
  width = 200,
  open: controlled,
  onOpenChange,
  className,
}: MenuProps) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlled ?? uncontrolled;
  const transition = useMotionTransition(snappy);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerWrapperRef = useRef<HTMLDivElement | null>(null);
  const { anchorRef, container } = usePopoverContainer();
  const wrapperRef = useCallback(
    (wrapper: HTMLDivElement | null) => {
      triggerWrapperRef.current = wrapper;
      anchorRef(wrapper);
    },
    [anchorRef],
  );

  const alignsCounts = items.some(isChecked);

  const setOpen = (next: boolean) => {
    setUncontrolled(next);
    onOpenChange?.(next);
  };

  return (
    <div ref={wrapperRef} className={cn("inline-flex", className)}>
      {/* Not modal, as a popover: the page stays live, and an item's handler can move focus on
          (a "Reply" to the composer) without the menu's focus trap pulling it back. */}
      <DropdownMenu.Root open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenu.Trigger asChild>
          {isValidElement(trigger) ? (
            trigger
          ) : (
            // Text or a fragment: give it a button, so the menu always has a focusable trigger.
            <button type="button" className={cn("min-h-control-md", interactive)}>
              {trigger}
            </button>
          )}
        </DropdownMenu.Trigger>
        <AnimatePresence>
          {open && (
            <DropdownMenu.Portal forceMount container={container}>
              <DropdownMenu.Content
                asChild
                forceMount
                align={align}
                sideOffset={GAP}
                loop
                collisionPadding={EDGE}
                // A press on the trigger toggles the menu itself. A menu still leaving (Motion keeps
                // it mounted) would otherwise take that press as outside it and close the menu the
                // press just reopened.
                onInteractOutside={(event) => {
                  if (
                    event.target instanceof Node &&
                    triggerWrapperRef.current?.contains(event.target) === true
                  ) {
                    event.preventDefault();
                  }
                }}
                onCloseAutoFocus={(event) => {
                  // An item that moved focus on (a "Reply" to the composer) keeps it there;
                  // otherwise focus goes back to the trigger.
                  const active = document.activeElement;
                  const movedOn =
                    active !== null &&
                    active !== document.body &&
                    panelRef.current?.contains(active) !== true;
                  if (movedOn) event.preventDefault();
                }}
              >
                <motion.div
                  ref={panelRef}
                  style={{ "--nha-menu-w": toCssLength(width) }}
                  className={panelClasses}
                  {...popoverMotion}
                  transition={transition}
                >
                  {entriesOf(items).map((entry) =>
                    entry.kind === "single" ? (
                      renderSingle(entry.item, entry.index, { renderLink, alignsCounts })
                    ) : (
                      <DropdownMenu.RadioGroup
                        key={entry.items[0]?.index}
                        value={String(entry.items.find(({ item }) => item.checked)?.index ?? "")}
                      >
                        {entry.items.map(({ item, index }) => (
                          <DropdownMenu.RadioItem
                            key={index}
                            value={String(index)}
                            disabled={item.disabled}
                            className={itemVariants({ danger: item.danger ?? false })}
                            onSelect={() => item.onSelect?.()}
                          >
                            <ItemContent item={item} alignsCounts={alignsCounts} />
                          </DropdownMenu.RadioItem>
                        ))}
                      </DropdownMenu.RadioGroup>
                    ),
                  )}
                </motion.div>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          )}
        </AnimatePresence>
      </DropdownMenu.Root>
    </div>
  );
}
