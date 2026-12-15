import { memberColours, type MemberColour } from "@nothomealone/contracts";
import { Icon, cn } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";

/** Each colour's swatch, its strong tone, spelled out so Tailwind finds every class. */
export const memberColourSwatches = {
  red: "bg-member-red",
  orange: "bg-member-orange",
  yellow: "bg-member-yellow",
  green: "bg-member-green",
  teal: "bg-member-teal",
  blue: "bg-member-blue",
  violet: "bg-member-violet",
  pink: "bg-member-pink",
} as const satisfies Record<MemberColour, string>;

/**
 * The member colour (docs/design-system/decisions/0007-member-colours.md): eight swatches, each a
 * native radio named by its colour, so the arrow keys move between them as in any radio group. The
 * chosen one carries a check, so the choice never rests on colour alone.
 */
export function ColourField({
  value,
  onChange,
}: {
  readonly value: MemberColour;
  readonly onChange: (colour: MemberColour) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <div role="radiogroup" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="type-label text-foreground">
        {t("colours.label")}
      </span>
      <div className="flex min-w-0 flex-wrap gap-1">
        {memberColours.map((colour) => (
          // The label is the 44px target, which the radio fills, unseen, so a tap or click lands on
          // the radio itself; the swatch under it shows the colour.
          <label
            key={colour}
            className="group relative grid size-control-md cursor-pointer place-items-center rounded-full has-disabled:cursor-not-allowed has-disabled:opacity-50"
          >
            <input
              type="radio"
              name={id}
              value={colour}
              checked={value === colour}
              aria-label={t(`colours.${colour}`)}
              className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed"
              onChange={() => {
                onChange(colour);
              }}
            />
            <span
              aria-hidden="true"
              className={cn(
                "grid size-8 place-items-center rounded-full text-brand-foreground ring-offset-2 ring-offset-card transition-shadow duration-fast",
                "group-hover:ring-2 group-hover:ring-border-strong peer-checked:ring-2 peer-checked:ring-foreground",
                "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring peer-focus-visible:outline-solid",
                memberColourSwatches[colour],
              )}
            >
              {value === colour ? <Icon name="check" size={16} /> : null}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
