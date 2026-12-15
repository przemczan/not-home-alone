import type { SecondFactor } from "@nothomealone/contracts";
import { Button, Icon, IconButton, Tooltip, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { momentFormatter } from "./write-error.ts";

/**
 * A card's one action, such as changing the password: what holds now in bold, what the action does
 * under it, and the buttons on the right, under the text when there's no room.
 */
export function ActionRow({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description: string;
  /** The row's buttons. */
  readonly children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
        <p className="m-0 type-body font-semibold break-words text-foreground">{title}</p>
        <p className="m-0 type-body-sm break-words text-muted-foreground">{description}</p>
      </div>
      {children === undefined ? null : <div className="flex flex-none gap-2">{children}</div>}
    </div>
  );
}

/** A card head's "Add" button: its icon alone on a phone, so the title keeps its room; its name stays its label. */
export function AddButton({
  label,
  loading = false,
  onClick,
}: {
  readonly label: string;
  readonly loading?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      iconLeft={<Icon name="plus" size={14} />}
      loading={loading}
      className="max-md:w-control-md max-md:gap-0 max-md:px-0"
      onClick={onClick}
    >
      <span className="max-md:sr-only">{label}</span>
    </Button>
  );
}

/** A card's list of passkeys or apps, named for screen readers by the card's title. */
export function MethodList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <ul
      aria-label={label}
      className="m-0 flex list-none flex-col rounded-lg border border-solid border-border p-0"
    >
      {children}
    </ul>
  );
}

/**
 * One passkey or app: its name and when it was added and last used, then its icon buttons. The
 * row never wraps, at 360px too: the text wraps within its column instead.
 */
export function MethodRow({
  factor,
  icon,
  children,
}: {
  readonly factor: SecondFactor;
  readonly icon: IconName;
  /** The row's icon buttons. */
  readonly children: ReactNode;
}) {
  const { t, i18n } = useTranslation("accounts");
  const format = momentFormatter(i18n.language);
  return (
    <li className="flex min-h-row min-w-0 items-center gap-3 border-b border-solid border-border py-2 pr-2 pl-4 last:border-b-0">
      {/* The tile gives way on a phone, where the buttons need the room. */}
      <span
        aria-hidden="true"
        className="hidden size-10 flex-none place-items-center rounded-md bg-secondary text-muted-foreground sm:grid"
      >
        <Icon name={icon} size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold break-words text-foreground">{factor.name}</span>
        <span className="type-body-sm break-words text-subtle-foreground">
          {t("signInMethods.authenticatorApps.addedAt", { moment: format(factor.createdAt) })}
          {" · "}
          {factor.lastUsedAt === null
            ? t("signInMethods.authenticatorApps.neverUsed")
            : t("signInMethods.authenticatorApps.lastUsedAt", {
                moment: format(factor.lastUsedAt),
              })}
        </span>
      </span>
      <span className="flex flex-none items-center gap-1">{children}</span>
    </li>
  );
}

interface RowActionProps {
  /** The button's name, with the object's: "Remove Laptop". */
  readonly label: string;
  /** The tooltip: the action in a word, or why it can't be done while disabled. */
  readonly hint: string;
  readonly icon: IconName;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

/**
 * An icon button with its tooltip, 44px square at every width. The tooltip describes it, so a
 * disabled one says why it is; it takes the place of the native title, which would show twice.
 */
export function RowAction({
  label,
  hint,
  icon,
  danger = false,
  disabled = false,
  onClick,
}: RowActionProps) {
  return (
    <Tooltip content={hint}>
      <IconButton
        label={label}
        title={undefined}
        icon={<Icon name={icon} size={16} />}
        disabled={disabled}
        className={
          danger
            ? "text-destructive-text enabled:hover:bg-destructive-subtle enabled:hover:text-destructive-text enabled:active:bg-destructive-subtle"
            : undefined
        }
        onClick={onClick}
      />
    </Tooltip>
  );
}
