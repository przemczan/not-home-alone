import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";

/** The theme the user picked on this device: `auto` follows the system's colour scheme. */
export type ThemePreference = "auto" | Theme;

/** The `localStorage` key that remembers the theme the user chose. */
export const THEME_STORAGE_KEY = "nha-theme";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/** The theme the user chose before, if storage holds one and can be read. */
function storedTheme(): Theme | undefined {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Remembers `preference`; `auto` forgets the stored choice. */
function storePreference(preference: ThemePreference): void {
  try {
    if (preference === "auto") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage may be full or blocked: the theme still changes, it is just not remembered.
  }
}

/** The system's colour scheme; light where `matchMedia` is missing. */
function systemTheme(): Theme {
  if (typeof window.matchMedia !== "function") return "light";
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light";
}

/** The theme to start with: the stored choice, else the system's colour scheme. */
export function initialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return storedTheme() ?? systemTheme();
}

/** The preference to start with: the stored choice, else `auto`. */
function initialPreference(): ThemePreference {
  if (typeof window === "undefined") return "auto";
  return storedTheme() ?? "auto";
}

/** Shows the page in `theme`: the tokens follow `data-theme` on `<html>`. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
}

/**
 * Shows the remembered theme (else the system's) before the app's first render, so every layout
 * opens in it, not only AppShell, and AppShell doesn't flash the light theme first. Call it once,
 * before `createRoot(…).render(…)`: the CSP allows no inline script in `index.html` to do it.
 */
export function applyInitialTheme(): void {
  applyTheme(initialTheme());
}

export interface UseThemeResult {
  /** The theme shown now. */
  theme: Theme;
  /** What the user picked on this device: `auto` while the theme follows the system. */
  preference: ThemePreference;
  /** Shows `theme` and remembers it. */
  setTheme: (theme: Theme) => void;
  /** Picks `auto` (forgets the stored choice and follows the system live), `light` or `dark`. */
  setPreference: (preference: ThemePreference) => void;
  /** Switches between light and dark and remembers the choice. */
  toggleTheme: () => void;
}

/**
 * The light/dark theme: starts from the user's stored choice (`localStorage` `nha-theme`), else the
 * system's `prefers-color-scheme`; keeps `data-theme` on `<html>` in step and stores every choice.
 * While the preference is `auto`, it follows the system's colour scheme as it changes.
 */
export function useTheme(): UseThemeResult {
  const [preference, setPreferenceState] = useState<ThemePreference>(initialPreference);
  const [system, setSystem] = useState<Theme>(() =>
    typeof window === "undefined" ? "light" : systemTheme(),
  );
  const theme = preference === "auto" ? system : preference;

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (preference !== "auto" || typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia(DARK_SCHEME_QUERY);
    const follow = (): void => {
      setSystem(query.matches ? "dark" : "light");
    };
    follow();
    query.addEventListener("change", follow);
    return () => {
      query.removeEventListener("change", follow);
    };
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    storePreference(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setPreference(theme === "dark" ? "light" : "dark");
  }, [setPreference, theme]);

  return { theme, preference, setTheme: setPreference, setPreference, toggleTheme };
}
