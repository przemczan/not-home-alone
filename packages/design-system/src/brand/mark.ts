/**
 * The "Not alone" mark (docs/design-system/decisions/0013-not-alone-logo.md): a roof drawn as one
 * rounded stroke over two filled dots, a grown-up and a child, in the accent colour on a rounded
 * square in the `muted` colour. Drawn on a 32-unit grid, as in docs/design-system/logo/. `<Logo />`
 * and the generated favicon and app icons (scripts/render-brand-icons.ts) draw it from here; a
 * test checks the logo files draw the same.
 */
export interface MarkDot {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface MarkDrawing {
  /** The roof: one open path, stroked with round caps and joins. */
  readonly roof: string;
  readonly roofWidth: number;
  /** The grown-up, then the child: filled circles under the roof. */
  readonly dots: readonly [MarkDot, MarkDot];
}

/** The side of the mark's square, in grid units. */
export const MARK_SIZE = 32;

export const MARK_VIEW_BOX = `0 0 ${MARK_SIZE} ${MARK_SIZE}`;

/** The square's corner radius on the 32-unit grid. */
export const MARK_CORNER_RADIUS = 8;

export const mark: MarkDrawing = {
  roof: "M5 15l11-9 11 9",
  roofWidth: 3.5,
  dots: [
    { cx: 12, cy: 21.5, r: 4.25 },
    { cx: 21.5, cy: 23, r: 2.75 },
  ],
};
