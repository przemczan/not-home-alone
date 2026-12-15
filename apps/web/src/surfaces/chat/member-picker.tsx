import type { Member } from "@nothomealone/contracts";
import { Checkbox } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";

/** A checkbox per member, under a legend; `picked` holds the ids ticked, and `error` shows under them. */
export function MemberPicker({
  label,
  members,
  picked,
  onChange,
  error,
}: {
  readonly label: string;
  readonly members: readonly Member[];
  readonly picked: readonly string[];
  readonly onChange: (picked: readonly string[]) => void;
  readonly error?: string | undefined;
}) {
  const { t } = useTranslation("chat");
  const errorId = useId();
  return (
    <fieldset
      aria-describedby={error === undefined ? undefined : errorId}
      className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0"
    >
      <legend className="mb-2 p-0 type-label text-foreground">{label}</legend>
      {members.length === 0 ? (
        <p className="m-0 type-body-sm text-subtle-foreground">{t("members.noneToAdd")}</p>
      ) : (
        members.map((member) => (
          <Checkbox
            key={member.id}
            label={member.displayName}
            checked={picked.includes(member.id)}
            onChange={(checked) => {
              onChange(checked ? [...picked, member.id] : picked.filter((id) => id !== member.id));
            }}
          />
        ))
      )}
      {error === undefined ? null : (
        <p id={errorId} className="m-0 mt-0.5 type-caption text-destructive-text">
          {error}
        </p>
      )}
    </fieldset>
  );
}
