import { useEffect, useState } from "react";

/** How much of the layout viewport's bottom the on-screen keyboard covers, in px. */
function measureKeyboardInset(viewport: VisualViewport): number {
  return Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
}

/**
 * The on-screen keyboard's height while `active`, from the visual viewport, so a sticky toolbar can
 * sit above it: phones shrink the visual viewport for the keyboard but leave the layout viewport,
 * which `sticky bottom-0` follows, behind it. 0 while inactive, and without a keyboard.
 */
export function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    // Older browsers, and jsdom, have no visual viewport.
    const viewport: VisualViewport | null | undefined = window.visualViewport;
    if (!active || viewport === null || viewport === undefined) return undefined;
    const update = (): void => {
      setInset(measureKeyboardInset(viewport));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);

  return active ? inset : 0;
}
