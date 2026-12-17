import { AnimatePresence, motion } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useId, useRef } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { dialogMotion, gentle, overlayMotion, useMotionTransition } from "../../lib/motion.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";

const panelClasses =
  "flex w-(--nha-dialog-w) max-w-full flex-col rounded-xl border border-solid border-border bg-popover text-foreground shadow-lg";

export interface DialogProps {
  /**
   * Shown as a modal while true. The dialog never closes itself: Escape, the close button and a
   * click outside it call `onClose`, and the caller sets `open` to false.
   * @defaultValue true
   */
  open?: boolean;
  /** The heading; it names the dialog (`aria-labelledby`). A confirm asks a question naming the object: "Sign out this session?". */
  title?: React.ReactNode;
  /** The consequence and the way back, under the title; it describes the dialog (`aria-describedby`). */
  description?: React.ReactNode;
  /** The body: a short form or more detail. */
  children?: React.ReactNode;
  /** Footer buttons, right-aligned under a hairline: secondary first, primary or danger last. */
  actions?: React.ReactNode;
  /** Called on Escape, the close button and a click outside; without it the dialog has no close button. */
  onClose?: () => void;
  /**
   * The close button's name in the screen's language.
   * @defaultValue "Close"
   */
  closeLabel?: string;
  /** The element focused when the dialog opens, such as the field it asks for; the first focusable element when left out. */
  initialFocus?: React.RefObject<HTMLElement | null>;
  /**
   * Width in px, at most the viewport less 2rem.
   * @defaultValue 480
   */
  width?: number;
  /** `danger` adds a warning glyph, for destructive confirmations. */
  tone?: "danger";
  /**
   * Renders the panel in place as a `<section>`, without the modal and its overlay (documentation, previews).
   * @defaultValue false
   */
  inline?: boolean;
  /** Classes for the panel. */
  className?: string;
}

interface DialogBodyProps extends Pick<
  DialogProps,
  "title" | "description" | "children" | "actions" | "onClose" | "closeLabel" | "tone"
> {
  /** Radix's Title and Description in the modal, so it names and describes the dialog; plain elements inline. */
  readonly Title: React.ElementType;
  readonly Description: React.ElementType;
  /** Inline only: Radix gives the modal's ids itself. */
  readonly titleId?: string;
  readonly descriptionId?: string;
}

function DialogBody({
  title,
  description,
  children,
  actions,
  onClose,
  closeLabel = "Close",
  tone,
  Title,
  Description,
  titleId,
  descriptionId,
}: DialogBodyProps) {
  return (
    <>
      <div className="flex flex-none items-start gap-3 px-5 pt-5">
        {tone === "danger" && (
          <span className="grid size-8 flex-none place-items-center rounded-full bg-destructive-subtle text-destructive-text">
            <Icon name="triangle-alert" size={16} />
          </span>
        )}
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
              className="m-0 mt-1 type-body text-muted-foreground"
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
            className="-mt-2.5 -mr-2.5"
          />
        )}
      </div>
      {/* The body scrolls between a fixed header and footer; its padding keeps focus rings inside. */}
      {children != null && (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">{children}</div>
      )}
      {actions != null ? (
        <div className="mt-5 flex flex-none flex-wrap justify-end gap-2 border-t border-solid border-border px-5 py-4">
          {actions}
        </div>
      ) : (
        <div className="h-5 flex-none" />
      )}
    </>
  );
}

/**
 * A modal dialog for confirmations and short forms, on Radix Dialog: focus stays inside it, the
 * page behind is hidden from assistive technology and doesn't scroll, and Escape or a click outside
 * asks to close. Focus moves to the first focusable element (pass `initialFocus` to choose another)
 * and returns to the opener on close. The overlay fades and the panel scales 0.96 → 1 on Motion's
 * `gentle` spring (nothing moves under reduced motion). The content renders only while open.
 *
 * @example
 * <Dialog
 *   open={confirming}
 *   onClose={() => setConfirming(false)}
 *   title="Sign out this session?"
 *   description="The device has to sign in again to use NotHomeAlone."
 *   actions={<><Button variant="secondary" onClick={cancel}>Cancel</Button><Button variant="danger" onClick={signOut}>Sign out session</Button></>}
 * />
 */
export function Dialog({
  open = true,
  initialFocus,
  width = 480,
  inline = false,
  className,
  ...body
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const transition = useMotionTransition(gentle);
  /** The element focused before the dialog opened, which gets focus back when it closes. */
  const opener = useRef<HTMLElement | null>(null);

  if (inline) {
    return (
      <section
        aria-labelledby={body.title != null ? titleId : undefined}
        aria-describedby={body.description != null ? descriptionId : undefined}
        style={{ "--nha-dialog-w": toCssLength(width) }}
        className={cn(panelClasses, className)}
      >
        <DialogBody
          {...body}
          Title="h2"
          Description="p"
          titleId={titleId}
          descriptionId={descriptionId}
        />
      </section>
    );
  }

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) body.onClose?.();
      }}
    >
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-modal bg-overlay backdrop-blur-overlay"
                {...overlayMotion}
                transition={transition}
              />
            </DialogPrimitive.Overlay>
            {/* Centres the panel and keeps it on screen, its body scrolling on a short one; clicks
                fall through to the overlay. Flex, not grid: an auto grid track grows to the panel's
                width and height, so its max-w-full and max-h-full would never hold it in. */}
            <div className="pointer-events-none fixed inset-0 z-modal flex items-center justify-center p-4">
              <DialogPrimitive.Content
                asChild
                forceMount
                // Without a description, no aria-describedby pointing at nothing.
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
                  // Radix gives focus back to its Trigger, which this Dialog doesn't use: back to the opener instead.
                  event.preventDefault();
                  if (opener.current?.isConnected === true) opener.current.focus();
                  opener.current = null;
                }}
              >
                <motion.div
                  style={{ "--nha-dialog-w": toCssLength(width) }}
                  className={cn(panelClasses, "pointer-events-auto max-h-full", className)}
                  {...dialogMotion}
                  transition={transition}
                >
                  <DialogBody
                    {...body}
                    Title={DialogPrimitive.Title}
                    Description={DialogPrimitive.Description}
                  />
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
