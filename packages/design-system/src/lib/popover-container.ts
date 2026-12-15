import { useCallback, useState } from "react";

/**
 * Where a popover (a Menu, SelectMenu's or Combobox's list, ReactionPicker) is portalled: into the
 * Dialog or sheet its trigger sits in, so it stacks above the modal (`z-dropdown` is below
 * `z-drawer` and `z-modal`) and inside its focus and scroll lock, or into `<body>` (null)
 * elsewhere.
 */
export function popoverContainer(trigger: Element | null): HTMLElement | null {
  return trigger?.closest<HTMLElement>("[role='dialog'], [role='alertdialog']") ?? null;
}

/**
 * The portal container of a popover: give `anchorRef` to an element around its trigger, and the
 * container is found as that element mounts.
 */
export function usePopoverContainer(): {
  anchorRef: (anchor: Element | null) => void;
  container: HTMLElement | null;
} {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const anchorRef = useCallback((anchor: Element | null) => {
    if (anchor !== null) setContainer(popoverContainer(anchor));
  }, []);
  return { anchorRef, container };
}
