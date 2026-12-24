import {
  useEffect,
  useRef,
  type HTMLAttributes,
  type PointerEvent,
  type SyntheticEvent,
} from "react";

/** How long a finger rests on an element before it counts as a long press. */
export const LONG_PRESS_MS = 500;

/** How far a finger may drift, in CSS pixels, and still press rather than scroll. */
const MOVE_TOLERANCE_PX = 10;

/** How long after the finger lifts its click may still come, to be swallowed. */
const CLICK_AFTER_RELEASE_MS = 300;

type LongPressHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onContextMenu"
>;

/** Stops a click before anything on the page sees it. */
function swallow(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Whether the event comes from the element itself: React also hands it the events of what it
 * renders elsewhere on the page, such as the items of a menu opened in it.
 */
function isInside(event: SyntheticEvent<HTMLElement>): boolean {
  return event.target instanceof Node && event.currentTarget.contains(event.target);
}

function stopSwallowingClicks() {
  window.removeEventListener("click", swallow, { capture: true });
}

/**
 * Calls `onLongPress` when a finger or pen rests on the element, or when its context menu is asked
 * for (a right click, the menu key, or a long press the browser reports as one), in place of the
 * browser's own menu.
 */
export function useLongPress(onLongPress: () => void): LongPressHandlers {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | undefined>(undefined);
  // Android reports a long press as a context menu too: the one press opens it once.
  const fired = useRef(false);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = undefined;
  };

  useEffect(() => {
    const pending = timer;
    return () => {
      window.clearTimeout(pending.current);
      stopSwallowingClicks();
    };
  }, []);

  const release = () => {
    cancel();
    if (!fired.current) return;
    fired.current = false;
    // The lifted finger still clicks whatever is under it now, such as the overlay of the sheet
    // the press opened, which would close it again.
    window.setTimeout(stopSwallowingClicks, CLICK_AFTER_RELEASE_MS);
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse" || !isInside(event)) return;
      cancel();
      fired.current = false;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        fired.current = true;
        cancel();
        window.addEventListener("click", swallow, { capture: true, once: true });
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (start.current === undefined) return;
      const moved = Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y);
      if (moved > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: release,
    onPointerCancel: release,
    onContextMenu: (event) => {
      if (!isInside(event)) return;
      event.preventDefault();
      cancel();
      if (!fired.current) onLongPress();
    },
  };
}
