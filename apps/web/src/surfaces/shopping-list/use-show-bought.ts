import { useState } from "react";

/** The `localStorage` key that remembers, on this device, whether bought items show. */
export const SHOW_BOUGHT_STORAGE_KEY = "nha-shopping-list-show-bought";

function storedShowBought(): boolean {
  try {
    return window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY) !== "false";
  } catch {
    // Storage may be blocked; bought items then show, as by default.
    return true;
  }
}

/**
 * Whether bought items show on a list: display only, remembered on this device for every list,
 * never on the server. They show until the member hides them.
 */
export function useShowBought(): readonly [boolean, (show: boolean) => void] {
  const [showBought, setShowBought] = useState(storedShowBought);
  function change(show: boolean) {
    setShowBought(show);
    try {
      if (show) window.localStorage.removeItem(SHOW_BOUGHT_STORAGE_KEY);
      else window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, "false");
    } catch {
      // Not remembered, but it still applies until the screen is left.
    }
  }
  return [showBought, change];
}
