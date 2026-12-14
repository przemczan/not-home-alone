/**
 * The media queries of Tailwind's breakpoints that layouts switch on, for code that must render
 * differently, not only style differently: `md` (768px), where the side bar replaces the phone's
 * bottom bar, and `lg` (1024px), where content widens up to `--nha-content-max`.
 */
export const breakpointQueries = {
  md: "(min-width: 768px)",
  lg: "(min-width: 1024px)",
} as const;
