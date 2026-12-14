import { eventScopes, type EventScope } from "@nothomealone/contracts";
import { Alert, Button, Dialog } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/** The whole series is the strongest choice; deleting is in the danger tone. */
function variantOf(scope: EventScope, danger: boolean) {
  if (scope === "series") return danger ? "danger" : "primary";
  return danger ? "danger-ghost" : "secondary";
}

export interface ScopeDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  /** Deleting is in the danger tone. */
  readonly danger?: boolean;
  /** Whether "This event" is offered: a change to the repeat itself is never for one alone. */
  readonly offersThis?: boolean;
  /** The scope being saved or deleted, whose button shows it is busy. */
  readonly pending: EventScope | undefined;
  /** Why the last try failed, or undefined. */
  readonly error: string | undefined;
  readonly onChoose: (scope: EventScope) => void;
  readonly onClose: () => void;
}

/**
 * Asks what a change or a delete of a repeating event is for: this event, this and the following
 * ones, or every one of the series (docs/calendar/decisions/0006-edit-and-delete.md).
 */
export function ScopeDialog({
  open,
  title,
  description,
  danger = false,
  offersThis = true,
  pending,
  error,
  onChoose,
  onClose,
}: ScopeDialogProps) {
  const { t } = useTranslation("calendar");
  const scopes = eventScopes.filter((scope) => offersThis || scope !== "this");
  return (
    <Dialog
      open={open}
      {...(danger ? { tone: "danger" as const } : {})}
      title={title}
      description={description}
      closeLabel={t("event.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("event.cancel")}
          </Button>
          {scopes.map((scope) => (
            <Button
              key={scope}
              variant={variantOf(scope, danger)}
              loading={pending === scope}
              disabled={pending !== undefined && pending !== scope}
              onClick={() => {
                onChoose(scope);
              }}
            >
              {t(`scopes.${scope}`)}
            </Button>
          ))}
        </>
      }
    >
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </Dialog>
  );
}
