import type { MapFlavor } from "@nothomealone/contracts";
import { useSyncExternalStore } from "react";

/**
 * The app's theme as `data-theme` on `<html>` shows it: the shell's theme hook keeps it in step
 * with the member's choice. Read from the page rather than calling that hook again, which would
 * hold a theme state of its own.
 */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    observer.disconnect();
  };
}

function currentFlavor(): MapFlavor {
  return document.documentElement.dataset["theme"] === "dark" ? "dark" : "light";
}

/** The map's flavour: dark while the app shows its dark theme, else light. */
export function useMapFlavor(): MapFlavor {
  return useSyncExternalStore(subscribe, currentFlavor, () => "light");
}

/** The map labels' language, as the map's route takes it: the page language's two letters. */
export function mapLanguageOf(language: string): string {
  const code = language.slice(0, 2).toLowerCase();
  return /^[a-z]{2}$/.test(code) ? code : "en";
}

/**
 * A design-system colour token's value on the page now, such as a member colour's strong tone,
 * for what MapLibre paints itself (rings and paths), where a CSS class can't reach.
 */
export function tokenColour(token: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(`--nha-${token}`)
    .trim();
  return value === "" ? "gray" : value;
}
