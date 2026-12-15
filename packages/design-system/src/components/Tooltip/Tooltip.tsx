import { AnimatePresence, motion } from "motion/react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cloneElement, isValidElement, useId, useState } from "react";
import type * as React from "react";
import { popoverMotion, snappy, useMotionTransition } from "../../lib/motion.ts";

/** The gap between the trigger and the tooltip, in px. */
const GAP = 6;

/** How long the pointer rests on the trigger before the tooltip shows, in ms; focus shows it at once. */
const DELAY = 300;

type Side = "top" | "bottom" | "left" | "right";

const tooltipClasses = [
  "pointer-events-none z-tooltip origin-(--radix-tooltip-content-transform-origin)",
  "whitespace-nowrap rounded-xs bg-inverse px-2 py-1.25 type-caption text-inverse-foreground shadow-md",
].join(" ");

export interface TooltipProps {
  /** The hint: a few words. */
  content: React.ReactNode;
  /**
   * The side of the trigger it shows on; it flips to the other side where there's no room.
   * @defaultValue "top"
   */
  side?: Side;
  /** The trigger: a focusable element, which gets `aria-describedby` pointing at the hint. */
  children: React.ReactNode;
  /** Forces it open (docs and previews); left out, it follows hover and focus. */
  open?: boolean;
}

/**
 * A short hint on hover and keyboard focus: labels icon-only buttons, explains truncated values or
 * metric definitions. It is a Radix Tooltip, portalled into the body and placed by its trigger: it
 * shows after a short rest of the pointer, or at once on keyboard focus, never takes focus, and
 * hides on blur, pointer leave and Escape. The trigger sits in a wrapper, so a disabled button
 * still shows it; the trigger is described by the hint whether it shows or not.
 *
 * @example
 * <Tooltip content="Export CSV">
 *   <IconButton label="Export" icon={<Icon name="download" />} />
 * </Tooltip>
 */
export function Tooltip({ content, side = "top", children, open: forced }: TooltipProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const open = forced ?? shown;
  const transition = useMotionTransition(snappy);

  const trigger = isValidElement<{ "aria-describedby"?: string }>(children)
    ? cloneElement(children, {
        "aria-describedby": [children.props["aria-describedby"], id].filter(Boolean).join(" "),
      })
    : children;

  return (
    <TooltipPrimitive.Provider delayDuration={DELAY} disableHoverableContent>
      <TooltipPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (forced === undefined) setShown(next);
        }}
      >
        <TooltipPrimitive.Trigger asChild>
          <span className="inline-flex">{trigger}</span>
        </TooltipPrimitive.Trigger>
        {/* Always there, so the trigger's description doesn't depend on the tooltip showing. */}
        <span id={id} hidden>
          {content}
        </span>
        <AnimatePresence>
          {open && (
            <TooltipPrimitive.Portal forceMount>
              <TooltipPrimitive.Content
                asChild
                forceMount
                side={side}
                sideOffset={GAP}
                collisionPadding={8}
              >
                <motion.div className={tooltipClasses} {...popoverMotion} transition={transition}>
                  {/* type-caption sets the size; the weight goes on the text, as the font shorthand would override it. */}
                  <span className="font-medium">{content}</span>
                </motion.div>
              </TooltipPrimitive.Content>
            </TooltipPrimitive.Portal>
          )}
        </AnimatePresence>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
