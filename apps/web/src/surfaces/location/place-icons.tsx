import type { PlaceIcon } from "@nothomealone/contracts";
import { Icon, type IconName } from "@nothomealone/design-system";

/** The design system's icon behind each of a place's icons. */
const glyphs: Record<PlaceIcon, IconName> = {
  pin: "map-pin",
  home: "house",
  "family-home": "house-heart",
  school: "school",
  work: "briefcase",
  sport: "dumbbell",
  swimming: "waves",
  shopping: "shopping-cart",
};

/** A place's glyph: the one shared by the form, the list and the map. Size is in px, in the design system's steps. */
export function PlaceGlyph({
  icon,
  size,
}: {
  readonly icon: PlaceIcon;
  readonly size?: 14 | 16 | 20;
}) {
  return <Icon name={glyphs[icon]} {...(size === undefined ? {} : { size })} />;
}
