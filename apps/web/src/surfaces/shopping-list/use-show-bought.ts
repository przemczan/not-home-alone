import { useState } from "react";

/** The `localStorage` key that remembers, on this device, whether the Bought group is open. */
export const SHOW_BOUGHT_STORAGE_KEY = "nha-shopping-list-show-bought";

/** The value stored while the group is open; the key is removed while it is closed. */
const SHOWN = "true";

function storedShowBought(): boolean {
  try {
    // Only "true" opens it. Before the group folded, hiding stored "false" and showing removed the
    // key, so a member who hid bought items still finds them closed.
    return window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY) === SHOWN;
  } catch {
    // Storage may be blocked; the group then starts closed, as by default.
    return false;
  }
}

/**
 * Whether a list's Bought group is open: display only, remembered on this device for every list,
 * never on the server. It starts closed until the member opens it.
 */
export function useShowBought(): readonly [boolean, (show: boolean) => void] {
  const [showBought, setShowBought] = useState(storedShowBought);
  function change(show: boolean) {
    setShowBought(show);
    try {
      if (show) window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, SHOWN);
      else window.localStorage.removeItem(SHOW_BOUGHT_STORAGE_KEY);
    } catch {
      // Not remembered, but it still applies until the screen is left.
    }
  }
  return [showBought, change];
}
