/**
 * The media queries of Tailwind's breakpoints that layouts switch on, for code that must render
 * differently, not only style differently: `md` (768px), where the side bar replaces the phone's
 * bottom bar, `lg` (1024px), where content widens up to `--nha-content-max`, and `xl` (1280px),
 * where a page may show a side column.
 */
export const breakpointQueries = {
  md: "(min-width: 768px)",
  lg: "(min-width: 1024px)",
  xl: "(min-width: 1280px)",
} as const;
