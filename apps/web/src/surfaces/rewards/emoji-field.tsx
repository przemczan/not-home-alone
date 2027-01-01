import { rewardEmoji } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * A reward's emoji: "No emoji", shown with the gift icon, then the fixed set, each a native radio
 * named in words, so the arrow keys move between them as in any radio group. "" is no emoji.
 */
export function RewardEmojiField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (emoji: string) => void;
}) {
  const { t } = useTranslation("rewards");
  const id = useId();
  const labelId = `${id}-label`;
  const option = (emoji: string, name: string, shown: ReactNode) => (
    <label
      key={emoji}
      title={name}
      className="relative grid size-control-md cursor-pointer place-items-center"
    >
      {/* The radio fills its label, unseen, so a tap or click lands on the radio itself. */}
      <input
        type="radio"
        name={id}
        value={emoji}
        checked={value === emoji}
        aria-label={name}
        className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none opacity-0"
        onChange={() => {
          onChange(emoji);
        }}
      />
      {/* The chosen one is ringed as well as tinted, so it never rests on colour alone. */}
      <span
        aria-hidden="true"
        className="grid size-full place-items-center rounded-md border border-solid border-border type-section-title text-muted-foreground transition-colors duration-fast ease-out peer-checked:border-indicator peer-checked:bg-brand-subtle peer-checked:ring-2 peer-checked:ring-indicator peer-checked:ring-inset peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-focus-visible:outline-solid"
      >
        {shown}
      </span>
    </label>
  );

  return (
    <div role="radiogroup" aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="type-label text-foreground">
        {t("emoji.label")}
        <span className="ml-1 font-normal text-subtle-foreground">{t("rewards.optional")}</span>
      </span>
      <div className="flex min-w-0 flex-wrap gap-1">
        {option("", t("emoji.none"), <Icon name="gift" size={20} />)}
        {rewardEmoji.map(({ emoji, name }) => option(emoji, t(`emoji.names.${name}`), emoji))}
      </div>
    </div>
  );
}
