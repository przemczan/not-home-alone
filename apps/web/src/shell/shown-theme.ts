import type { Theme } from "@nothomealone/design-system";
import { createContext, use } from "react";

/** The theme the shell shows now, so a page can pick the brand file drawn for it. */
export const ShownThemeContext = createContext<Theme>("light");

export function useShownTheme(): Theme {
  return use(ShownThemeContext);
}
