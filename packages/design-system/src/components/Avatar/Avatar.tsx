import { cva } from "class-variance-authority";
import { cn } from "../../lib/cn.ts";
import { memberColourTones, type MemberColour } from "../../lib/memberColour.ts";

const avatarVariants = cva(
  "inline-grid flex-none place-items-center overflow-hidden rounded-full",
  {
    variants: {
      size: {
        xs: "size-5 type-caption",
        sm: "size-6 type-caption",
        md: "size-8 type-caption",
        lg: "size-10 type-body",
        xl: "size-14 type-section-title",
      },
    },
    defaultVariants: { size: "md" },
  },
);

/**
 * Text is never under 14px (docs/design-system/decisions/0006), and two 14px initials don't fit a
 * circle under 32px, so the small sizes show the first initial only.
 */
const initialsCount = { xs: 1, sm: 1, md: 2, lg: 2, xl: 2 } as const;

/**
 * The initials' colours when no member colour is given, picked by the name's hash: the source's
 * blue, green, amber, ember, gray and red ramps (100 fill, 700 text), as the semantic subtle/foreground
 * pairs closest to them.
 */
const palette = [
  "bg-info-subtle text-info-foreground",
  "bg-success-subtle text-success-foreground",
  "bg-warning-subtle text-warning-foreground",
  "bg-brand-subtle text-brand-subtle-foreground",
  "bg-neutral-subtle text-neutral-foreground",
  "bg-destructive-subtle text-destructive-text",
] as const;

/** Up to `count` initials, from the first words of the name. */
export function initialsOf(name: string, count = 2): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, count)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

/** The same name always gets the same colour. */
export function paletteIndexOf(name: string): number {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash % palette.length;
}

export interface AvatarProps {
  /** Full name: the initials, the colour and the accessible name are derived from it. */
  name?: string;
  /** Image URL; without it the avatar shows the initials. */
  src?: string;
  /**
   * The member's colour, one of the eight or a custom `#rrggbb`: initials in its text tone on its
   * tint, and a ring in its strong tone, around a photo too. Without it the initials take a colour
   * from the name's hash, and no ring.
   */
  color?: MemberColour;
  /**
   * Diameter: `xs` 20px, `sm` 24px, `md` 32px, `lg` 40px, `xl` 56px. `xs` and `sm` show one
   * initial, the larger sizes two.
   * @defaultValue "md"
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

/** The fill behind the photo or initials, and the ring when the member has a colour. */
function colourClasses(name: string, src: string | undefined, color: MemberColour | undefined) {
  if (color === undefined) return src ? "bg-neutral-subtle" : palette[paletteIndexOf(name)];
  return cn(
    "ring-2 ring-(--nha-member-strong) ring-offset-1 ring-offset-card",
    src ? "bg-neutral-subtle" : "bg-(--nha-member-tint) text-(--nha-member-text)",
  );
}

/**
 * A circular member avatar: their photo, or their initials in their member colour; for user
 * tables, the audit log and the topbar.
 *
 * @example
 * <Avatar name="Marta Kowalska" color="teal" size="sm" />
 */
export function Avatar({ name = "", src, color, size = "md", className }: AvatarProps) {
  const labelled = name.trim() !== "";
  const tones = color === undefined ? undefined : memberColourTones(color);
  return (
    <span
      role={labelled ? "img" : undefined}
      aria-label={labelled ? name : undefined}
      aria-hidden={labelled ? undefined : true}
      title={labelled ? name : undefined}
      className={cn(avatarVariants({ size }), colourClasses(name, src, color), className)}
      style={{
        "--nha-member-strong": tones?.strong,
        "--nha-member-tint": tones?.tint,
        "--nha-member-text": tones?.text,
      }}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true" className="font-semibold">
          {initialsOf(name, initialsCount[size])}
        </span>
      )}
    </span>
  );
}
