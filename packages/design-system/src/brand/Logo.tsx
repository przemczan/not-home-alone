import { cn, toCssLength } from "../lib/index.ts";
import { MARK_CORNER_RADIUS, MARK_SIZE, MARK_VIEW_BOX, mark } from "./mark.ts";
import { PRODUCT_NAME } from "./product-name.ts";
import { toneTheme, type BrandTone } from "./tone.ts";
import { Wordmark } from "./Wordmark.tsx";

export interface LogoProps {
  /**
   * `horizontal`: the mark and the Wordmark; `mark`: the mark alone, as in the header.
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
   * The mark's side, in px; the name is three quarters of it.
   * @defaultValue 32
   */
  size?: number;
  className?: string;
}

interface MarkProps {
  /** Names the mark when it stands alone; left out, the mark is decorative (the Wordmark names the logo). */
  readonly label?: string | undefined;
}

/**
 * The mark (see mark.ts): the roof and the two dots in `indicator` on a rounded square in `background`, the
 * same drawing and colours as brand/logo-mark-light.svg and logo-mark-dark.svg, inline so it
 * follows the theme.
 */
function Mark({ label }: MarkProps) {
  const { roof, roofWidth, dots } = mark;
  return (
    <svg
      viewBox={MARK_VIEW_BOX}
      focusable="false"
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      className="block size-(--nha-logo-size) flex-none"
    >
      <rect
        width={MARK_SIZE}
        height={MARK_SIZE}
        rx={MARK_CORNER_RADIUS}
        className="fill-background"
      />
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
    </svg>
  );
}

/**
 * NotHomeAlone's logo: the mark and the Wordmark, or the mark alone. It is the only way screens
 * show the brand. The Wordmark's live text names it; the mark alone is an image named
 * "NotHomeAlone".
 *
 * @example
 * <Logo />
 * <Logo variant="mark" />
 */
export function Logo({ variant = "horizontal", tone = "auto", size = 32, className }: LogoProps) {
  return (
    <span
      data-theme={toneTheme(tone)}
      style={{ "--nha-logo-size": toCssLength(size) }}
      className={cn("inline-flex flex-none items-center gap-2", className)}
    >
      <Mark label={variant === "mark" ? PRODUCT_NAME : undefined} />
      {variant === "horizontal" && <Wordmark tone={tone} size={Math.round(size * 0.75)} />}
    </span>
  );
}
