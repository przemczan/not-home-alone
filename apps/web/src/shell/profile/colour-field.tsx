import {
  customMemberColourSchema,
  isCustomMemberColour,
  memberColours,
  type MemberColour,
  type ShownMemberColour,
} from "@nothomealone/contracts";
import { Icon, cn, memberColourTones } from "@nothomealone/design-system";
import { useId, useRef, useState } from "react";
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

/** The radio fills its 44px label, unseen, so a tap or click lands on the radio itself. */
const radioClasses =
  "peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed";

const labelClasses =
  "group relative grid size-control-md cursor-pointer place-items-center rounded-full has-disabled:cursor-not-allowed has-disabled:opacity-50";

const swatchClasses = cn(
  "grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-card transition-shadow duration-fast",
  "group-hover:ring-2 group-hover:ring-border-strong peer-checked:ring-2 peer-checked:ring-foreground",
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring peer-focus-visible:outline-solid",
);

type ColourFieldProps =
  | {
      readonly value: MemberColour;
      readonly onChange: (colour: MemberColour) => void;
      /** The eight only, as a notes folder's colour is. */
      readonly custom?: false;
    }
  | {
      readonly value: ShownMemberColour;
      readonly onChange: (colour: ShownMemberColour) => void;
      /** A ninth choice, a colour of the member's own from the browser's colour picker. */
      readonly custom: true;
    };

/**
 * The member colour (docs/design-system/decisions/0007-member-colours.md): eight swatches, each a
 * native radio named by its colour, so the arrow keys move between them as in any radio group. The
 * chosen one carries a check, so the choice never rests on colour alone. With `custom`, a ninth
 * radio, "Custom colour", opens the browser's colour picker and shows the colour picked in it.
 */
export function ColourField(props: ColourFieldProps) {
  const { value } = props;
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
          <label key={colour} className={labelClasses}>
            <input
              type="radio"
              name={id}
              value={colour}
              checked={value === colour}
              aria-label={t(`colours.${colour}`)}
              className={radioClasses}
              onChange={() => {
                props.onChange(colour);
              }}
            />
            <span
              aria-hidden="true"
              className={cn(swatchClasses, "text-brand-foreground", memberColourSwatches[colour])}
            >
              {value === colour ? <Icon name="check" size={16} /> : null}
            </span>
          </label>
        ))}
        {props.custom ? (
          <CustomColourOption name={id} value={props.value} onChange={props.onChange} />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The ninth radio: checked while the value is a custom colour. Choosing it opens the colour
 * picker, and takes back the colour last picked, so a member who tried one of the eight can return
 * to their own. Until a colour is picked the swatch shows a palette on a neutral fill.
 */
function CustomColourOption({
  name,
  value,
  onChange,
}: {
  readonly name: string;
  readonly value: ShownMemberColour;
  readonly onChange: (colour: ShownMemberColour) => void;
}) {
  const { t } = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const checked = isCustomMemberColour(value);
  const [lastPicked, setLastPicked] = useState(checked ? value : undefined);
  const shown = checked ? value : lastPicked;
  return (
    <label className={labelClasses}>
      <input
        type="radio"
        name={name}
        value="custom"
        checked={checked}
        aria-label={t("colours.custom")}
        className={radioClasses}
        onChange={() => {
          if (shown !== undefined) onChange(shown);
        }}
        onClick={() => {
          picker.current?.showPicker();
        }}
      />
      {/* Under the swatch, so the browser opens its picker there; the radio above is what is reached. */}
      <input
        ref={picker}
        type="color"
        tabIndex={-1}
        aria-hidden="true"
        defaultValue={shown}
        className="pointer-events-none absolute inset-0 size-full opacity-0"
        onChange={(event) => {
          // The browser gives `#rrggbb`; lowercase, as the server stores it.
          const picked = customMemberColourSchema.safeParse(event.target.value.toLowerCase());
          if (!picked.success) return;
          setLastPicked(picked.data);
          onChange(picked.data);
        }}
      />
      <span
        aria-hidden="true"
        className={cn(
          swatchClasses,
          shown === undefined
            ? "bg-neutral-subtle text-neutral-foreground"
            : "bg-(--nha-member-strong) text-brand-foreground",
        )}
        style={{
          "--nha-member-strong": shown === undefined ? undefined : memberColourTones(shown).strong,
        }}
      >
        {checked ? (
          <Icon name="check" size={16} />
        ) : shown === undefined ? (
          <Icon name="palette" size={16} />
        ) : null}
      </span>
    </label>
  );
}
