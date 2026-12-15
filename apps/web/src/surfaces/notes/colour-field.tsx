import { memberColours, type MemberColour, type NoteColour } from "@nothomealone/contracts";
import { RadioGroup, cn } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";

/** Each colour's tint behind a coloured note, spelled out so Tailwind finds every class. */
export const noteTints = {
  red: "bg-member-red-subtle",
  orange: "bg-member-orange-subtle",
  yellow: "bg-member-yellow-subtle",
  green: "bg-member-green-subtle",
  teal: "bg-member-teal-subtle",
  blue: "bg-member-blue-subtle",
  violet: "bg-member-violet-subtle",
  pink: "bg-member-pink-subtle",
} as const satisfies Record<MemberColour, string>;

/** The radio's value for "No colour", which no member colour is named. */
const NO_COLOUR = "none";

/**
 * A note's colour (docs/notes/spec.md › Folders, pins and archive): "No colour" and the eight
 * member colours, each a named radio with its swatch, and help under them when given.
 */
export function NoteColourField({
  value,
  onChange,
  disabled,
  hint,
}: {
  readonly value: NoteColour;
  readonly onChange: (colour: NoteColour) => void;
  readonly disabled?: boolean;
  readonly hint?: string;
}) {
  const { t } = useTranslation("notes");
  const hintId = useId();
  const field = (
    <RadioGroup
      label={t("colour.label")}
      aria-describedby={hint === undefined ? undefined : hintId}
      direction="row"
      value={value ?? NO_COLOUR}
      disabled={disabled === true}
      onChange={(chosen) => {
        if (chosen === NO_COLOUR) {
          onChange(null);
          return;
        }
        const colour = memberColours.find((candidate) => candidate === chosen);
        if (colour !== undefined) onChange(colour);
      }}
      options={[
        {
          value: NO_COLOUR,
          label: (
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-5 flex-none rounded-full border border-solid border-border bg-card"
              />
              {t("colour.none")}
            </span>
          ),
        },
        ...memberColours.map((colour) => ({
          value: colour,
          label: (
            <span className="flex items-center gap-2">
              {/* The colour's name names the radio; the swatch shows it. */}
              <span
                aria-hidden="true"
                className={cn("size-5 flex-none rounded-full", memberColourSwatches[colour])}
              />
              {t(`colours.${colour}`, { ns: "common" })}
            </span>
          ),
        })),
      ]}
    />
  );
  if (hint === undefined) return field;
  return (
    <div className="flex flex-col gap-1">
      {field}
      <p id={hintId} className="m-0 type-body-sm text-subtle-foreground">
        {hint}
      </p>
    </div>
  );
}
