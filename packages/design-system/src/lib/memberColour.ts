/** docs/design-system/spec.md#member-colours: the eight member colours. */
export const memberColours = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;
export type NamedMemberColour = (typeof memberColours)[number];

/** A colour the member picked themselves: `#rrggbb`, in lowercase. */
export type CustomMemberColour = `#${string}`;

/** One of the eight member colours, or one the member picked themselves. */
export type MemberColour = NamedMemberColour | CustomMemberColour;

/** Whether `colour` is one the member picked themselves rather than one of the eight. */
export function isCustomMemberColour(colour: MemberColour): colour is CustomMemberColour {
  return colour.startsWith("#");
}

/**
 * A member colour's three tones, as CSS colours. Set them on an element as the custom properties
 * `--nha-member-strong`, `--nha-member-tint` and `--nha-member-text` (a `style` object literal,
 * which the CSP lets through), read by classes such as `bg-(--nha-member-tint)
 * text-(--nha-member-text) ring-(--nha-member-strong)`.
 */
export interface MemberColourTones {
  /** The strong tone: the avatar ring, the calendar event's bar, a swatch or a dot. */
  readonly strong: string;
  /** The tint: behind avatar initials and calendar events. */
  readonly tint: string;
  /** The text tone on the tint. */
  readonly text: string;
}

/**
 * The tones of `colour`: one of the eight's tokens, or a custom colour itself, with its tint and
 * text tone mixed from it as the spec says, by the theme's amounts in member-colours.css.
 *
 * @example
 * const tones = memberColourTones("#3a7bd5");
 * <span style={{ "--nha-member-tint": tones.tint }} className="bg-(--nha-member-tint)" />
 */
export function memberColourTones(colour: MemberColour): MemberColourTones {
  if (isCustomMemberColour(colour)) {
    return {
      strong: colour,
      tint: `color-mix(in srgb, ${colour} var(--nha-member-custom-tint-amount), var(--nha-card))`,
      text: `color-mix(in srgb, ${colour} 40%, var(--nha-member-custom-ink))`,
    };
  }
  return {
    strong: `var(--nha-member-${colour})`,
    tint: `var(--nha-member-${colour}-subtle)`,
    text: `var(--nha-member-${colour}-foreground)`,
  };
}
