import { memberColours, type MemberColour } from "@nothomealone/contracts";
import { RadioGroup, cn } from "@nothomealone/design-system";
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

/** The member colour (docs/design-system/decisions/0007-member-colours.md): eight radios, each named. */
export function ColourField({
  value,
  onChange,
}: {
  readonly value: MemberColour;
  readonly onChange: (colour: MemberColour) => void;
}) {
  const { t } = useTranslation();
  return (
    <RadioGroup
      label={t("colours.label")}
      direction="row"
      value={value}
      onChange={(chosen) => {
        const colour = memberColours.find((candidate) => candidate === chosen);
        if (colour !== undefined) onChange(colour);
      }}
      options={memberColours.map((colour) => ({
        value: colour,
        label: (
          <span className="flex items-center gap-2">
            {/* The colour's name names the radio; the swatch shows it. */}
            <span
              aria-hidden="true"
              className={cn("size-5 flex-none rounded-full", memberColourSwatches[colour])}
            />
            {t(`colours.${colour}`)}
          </span>
        ),
      }))}
    />
  );
}
