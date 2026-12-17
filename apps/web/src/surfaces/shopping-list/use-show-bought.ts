import { useState } from "react";

/** The `localStorage` key that remembers, on this device, whether the Bought group is open. */
export const SHOW_BOUGHT_STORAGE_KEY = "nha-shopping-list-show-bought";

/** The value stored while the group is closed; the key is removed while it is open. */
const HIDDEN = "false";

function storedShowBought(): boolean {
  try {
    // Only "false" closes it, as hiding bought items always stored; a "true" stored while the
    // group started closed opens it, as nothing stored does.
    return window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY) !== HIDDEN;
  } catch {
    // Storage may be blocked; the group then starts open, as by default.
    return true;
  }
}

/**
 * Whether a list's Bought group is open: display only, remembered on this device for every list,
 * never on the server. It starts open, so an item just ticked stays in sight to be unticked, until
 * the member closes it (docs/shopping-list/decisions/0005-condensed-list-screen.md).
 */
export function useShowBought(): readonly [boolean, (show: boolean) => void] {
  const [showBought, setShowBought] = useState(storedShowBought);
  function change(show: boolean) {
    setShowBought(show);
    try {
      if (show) window.localStorage.removeItem(SHOW_BOUGHT_STORAGE_KEY);
      else window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, HIDDEN);
    } catch {
      // Not remembered, but it still applies until the screen is left.
    }
  }
  return [showBought, change];
}
