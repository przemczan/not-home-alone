import { cva } from "class-variance-authority";
import { useId, useRef } from "react";
import type * as React from "react";
import { Drawer as Sheet } from "vaul";
import { breakpointQueries } from "../../lib/breakpoints.ts";
import { cn } from "../../lib/cn.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
import { useMediaQuery } from "../../lib/useMediaQuery.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";

const drawerVariants = cva("flex flex-col bg-popover text-foreground", {
  variants: {
    side: {
      right:
        "fixed inset-y-0 right-0 z-drawer h-full w-(--nha-drawer-w) max-w-full border-l border-solid border-border shadow-lg",
      // The bottom safe area pads the sheet, so its last row stays above the home indicator.
      bottom:
        "fixed inset-x-0 bottom-0 z-drawer max-h-11/12 w-full rounded-t-xl border-t border-solid border-border pb-safe shadow-lg",
      inline: "h-full w-(--nha-drawer-w) max-w-full border-l border-solid border-border",
    },
  },
});

export interface DrawerProps {
  /**
   * Shown as a modal sheet while true. Like Dialog, it never closes itself: Escape, the close
   * button, a click outside and a drag down call `onClose`.
   * @defaultValue true
   */
  open?: boolean;
  /** The heading; it names the drawer (`aria-labelledby`). */
  title?: React.ReactNode;
  /** A line under the title, such as the record's time and ID; it describes the drawer. */
  description?: React.ReactNode;
  /** The scrolling body. */
  children?: React.ReactNode;
  /** Footer actions, right-aligned under a hairline that stays at the bottom. */
  footer?: React.ReactNode;
  /**
   * Called on Escape, the close button, a click outside and a drag down; without it there is no
   * close button nor drag handle, and only the caller's own action closes it.
   */
  onClose?: () => void;
  /**
   * The close button's name in the screen's language.
   * @defaultValue "Close"
   */
  closeLabel?: string;
  /** The element focused when the drawer opens; the first focusable element when left out. */
  initialFocus?: React.RefObject<HTMLElement | null>;
  /**
   * Where the panel comes from: `right`, a bottom sheet on phones and a side sheet from the right
   * from 768px; `bottom`, a bottom sheet at every width.
   * @defaultValue "right"
   */
  placement?: "right" | "bottom";
  /**
   * Width in px, at most the viewport; only for the side sheet.
   * @defaultValue 480
   */
  width?: number;
  /**
   * Renders the panel in place as an `<aside>`, without the modal and its overlay.
   * @defaultValue false
   */
  inline?: boolean;
  /** Classes for the panel. */
  className?: string;
}

interface DrawerBodyProps extends Pick<
  DrawerProps,
  "title" | "description" | "children" | "footer" | "onClose" | "closeLabel"
> {
  /** Vaul's Title and Description in the modal, so they name and describe it; plain elements inline. */
  readonly Title: React.ElementType;
  readonly Description: React.ElementType;
  /** Inline only: Radix gives the modal's ids itself. */
  readonly titleId?: string;
  readonly descriptionId?: string;
}

function DrawerBody({
  title,
  description,
  children,
  footer,
  onClose,
  closeLabel = "Close",
  Title,
  Description,
  titleId,
  descriptionId,
}: DrawerBodyProps) {
  return (
    <>
      <header className="flex flex-none items-start gap-3 border-b border-solid border-border px-5 py-4">
        <div className="min-w-0 flex-1">
          {title != null && (
            <Title
              {...(titleId !== undefined && { id: titleId })}
              className="m-0 type-section-title text-foreground"
            >
              {title}
            </Title>
          )}
          {description != null && (
            <Description
              {...(descriptionId !== undefined && { id: descriptionId })}
              className="m-0 mt-0.5 type-body-sm text-subtle-foreground"
            >
              {description}
            </Description>
          )}
        </div>
        {onClose && (
          <IconButton
            label={closeLabel}
            icon={<Icon name="x" />}
            onClick={onClose}
            className="-my-2 -mr-2.5"
          />
        )}
      </header>
      {children != null && <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>}
      {footer != null && (
        <footer
          className={cn(
            "flex flex-none justify-end gap-2 px-5 py-3",
            // Without a body the header's own line is right above.
            children != null && "border-t border-solid border-border",
          )}
        >
          {footer}
        </footer>
      )}
    </>
  );
}

/**
 * A sheet for a record's details or a longer form, on Vaul: a bottom sheet with a drag handle on
 * phones (and at every width with `placement="bottom"`), a side sheet from the right from 768px.
 * Focus stays inside, the page behind doesn't scroll, and Escape, a click outside or a drag down
 * asks to close. It slides in over `slow` and out over `base` on the sheet easing (none with
 * reduced motion). The content renders only while open.
 *
 * @example
 * <Drawer open={event !== null} onClose={() => setEvent(null)} title="Session signed out" description="20 Oct, 14:02 UTC · evt_10482">
 *   <DescriptionList items={fields} />
 * </Drawer>
 */
export function Drawer({
  open = true,
  placement = "right",
  width = 480,
  inline = false,
  initialFocus,
  className,
  ...body
}: DrawerProps) {
  const titleId = useId();
  const descriptionId = useId();
  const wide = useMediaQuery(breakpointQueries.md);
  const side = placement === "right" && wide ? "right" : "bottom";
  /** The element focused before the drawer opened, which gets focus back when it closes. */
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);

  /** Whether something outside the drawer took focus as it closed. */
  function focusMovedOn(): boolean {
    const active = document.activeElement;
    return (
      active !== null && active !== document.body && content.current?.contains(active) !== true
    );
  }

  if (inline) {
    return (
      <aside
        aria-labelledby={body.title != null ? titleId : undefined}
        aria-describedby={body.description != null ? descriptionId : undefined}
        style={{ "--nha-drawer-w": toCssLength(width) }}
        className={cn(drawerVariants({ side: "inline" }), className)}
      >
        <DrawerBody
          {...body}
          Title="h2"
          Description="p"
          titleId={titleId}
          descriptionId={descriptionId}
        />
      </aside>
    );
  }

  return (
    <Sheet.Root
      open={open}
      direction={side}
      onOpenChange={(next) => {
        if (!next) body.onClose?.();
      }}
      // Without onClose nothing closes it, so it can't be dragged away either.
      dismissible={body.onClose !== undefined}
      // A modal takes focus as it opens: Vaul leaves it on the opener unless told.
      autoFocus
    >
      <Sheet.Portal>
        <Sheet.Overlay className="fixed inset-0 z-drawer bg-overlay backdrop-blur-overlay" />
        <Sheet.Content
          ref={content}
          {...(body.description == null && { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            // Still the opener: Radix moves focus only after this event.
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            if (initialFocus?.current == null) return;
            event.preventDefault();
            initialFocus.current.focus();
          }}
          onCloseAutoFocus={(event) => {
            // Radix gives focus back to its Trigger, which this Drawer doesn't use: back to the opener
            // instead, unless an action moved focus on (an Edit to the field it opens), which keeps it.
            event.preventDefault();
            if (!focusMovedOn() && opener.current?.isConnected === true) opener.current.focus();
            opener.current = null;
          }}
          style={{ "--nha-drawer-w": toCssLength(width) }}
          className={cn(drawerVariants({ side }), className)}
        >
          {/* No handle on a sheet that can't be dragged away. */}
          {side === "bottom" && body.onClose !== undefined && (
            <Sheet.Handle className="mt-2 mb-1 flex-none" aria-hidden="true" />
          )}
          <DrawerBody {...body} Title={Sheet.Title} Description={Sheet.Description} />
        </Sheet.Content>
      </Sheet.Portal>
    </Sheet.Root>
  );
}
