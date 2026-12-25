import { cn, toCssLength } from "../lib/index.ts";
import { MARK_CORNER_RADIUS, MARK_SIZE, MARK_VIEW_BOX, mark } from "./mark.ts";
import { LOGO_VIEW_BOX, LOGO_WIDTH, name } from "./name.ts";
import { PRODUCT_NAME } from "./product-name.ts";
import { toneTheme, type BrandTone } from "./tone.ts";

export interface LogoProps {
  /**
   * `horizontal`: the full logo, the mark and the name; `mark`: the mark alone, as beside the
   * family name.
   * @defaultValue "horizontal"
   */
  variant?: "horizontal" | "mark";
  /**
   * `auto` follows the theme; `light` / `dark` keep that theme's colours. The logo is never
   * recoloured.
   * @defaultValue "auto"
   */
  tone?: BrandTone;
  /**
   * The logo's height, in px. The full logo shrinks in proportion where there is less room than its
   * width at this height.
   * @defaultValue 32
   */
  size?: number;
  className?: string;
}

/**
 * The mark's shapes (see mark.ts): the roof and the two dots in `indicator` on a rounded square in
 * `muted`.
 */
function MarkShapes() {
  const { roof, roofWidth, dots } = mark;
  return (
    <>
      <rect width={MARK_SIZE} height={MARK_SIZE} rx={MARK_CORNER_RADIUS} className="fill-muted" />
      <path
        d={roof}
        fill="none"
        strokeWidth={roofWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-indicator"
      />
      {dots.map((dot) => (
        <circle
          key={`${dot.cx},${dot.cy}`}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          className="fill-indicator"
        />
      ))}
    </>
  );
}

/** The name's outlines (see name.ts): "not" in `indicator`, "homealone" in `foreground`. */
function NameShapes() {
  return (
    <g transform={name.transform}>
      <path d={name.not} className="fill-indicator" />
      <path d={name.homealone} className="fill-foreground" />
    </g>
  );
}

/**
 * NotHomeAlone's logo: the mark and the name, or the mark alone, as one image named "NotHomeAlone".
 * It is the only way screens show the brand. The drawing and colours are those of
 * brand/nothomealone-logo-*.svg and nothomealone-icon-*.svg, inline so they follow the theme.
 *
 * @example
 * <Logo />
 * <Logo variant="mark" />
 */
export function Logo({ variant = "horizontal", tone = "auto", size = 32, className }: LogoProps) {
  const full = variant === "horizontal";
  const width = full ? (size * LOGO_WIDTH) / MARK_SIZE : size;
  return (
    <span
      data-theme={toneTheme(tone)}
      style={{ "--nha-logo-width": toCssLength(width) }}
      className={cn("inline-flex", full ? "min-w-0" : "flex-none", className)}
    >
      <svg
        viewBox={full ? LOGO_VIEW_BOX : MARK_VIEW_BOX}
        role="img"
        aria-label={PRODUCT_NAME}
        focusable="false"
        className="block h-auto w-(--nha-logo-width) max-w-full"
      >
        <MarkShapes />
        {full && <NameShapes />}
      </svg>
    </span>
  );
}
