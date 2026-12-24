import type { OutsideCalendar } from "@nothomealone/contracts";
import { Alert, Button } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useRemoveOutsideCalendar, useShareOutsideCalendar } from "../../api/calendar.ts";
import { SheetOrDialog } from "./sheet-or-dialog.tsx";
import { useRefusalText } from "./use-refusal-text.ts";

interface ConfirmationProps {
  readonly calendar: OutsideCalendar;
  readonly onClose: () => void;
  readonly onDone: () => void;
}

/** Asks before an outside calendar and its events are removed for everyone who sees them. */
export function RemoveOutsideCalendar({ calendar, onClose, onDone }: ConfirmationProps) {
  const { t } = useTranslation("calendar");
  const remove = useRemoveOutsideCalendar(calendar.id);
  return (
    <Confirmation
      title={t("outside.remove.title", { name: calendar.name })}
      text={calendar.private ? t("outside.remove.private") : t("outside.remove.shared")}
      confirm={t("outside.panel.remove")}
      danger
      action={remove}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

/** Asks before a private outside calendar is shared, which can't be undone. */
export function ShareOutsideCalendar({ calendar, onClose, onDone }: ConfirmationProps) {
  const { t } = useTranslation("calendar");
  const share = useShareOutsideCalendar(calendar.id);
  return (
    <Confirmation
      title={t("outside.share.title", { name: calendar.name })}
      text={t("outside.share.text")}
      confirm={t("outside.share.confirm")}
      action={share}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function Confirmation({
  title,
  text,
  confirm,
  danger = false,
  action,
  onClose,
  onDone,
}: {
  readonly title: string;
  readonly text: string;
  readonly confirm: string;
  readonly danger?: boolean;
  readonly action: {
    readonly isPending: boolean;
    readonly error: Error | null;
    readonly mutate: (variables: undefined, options: { readonly onSuccess: () => void }) => void;
  };
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation("calendar");
  const refusalText = useRefusalText();
  return (
    <SheetOrDialog
      title={<span className="wrap-anywhere">{title}</span>}
      description={text}
      onClose={onClose}
      actions={{
        error:
          action.error === null ? null : <Alert tone="danger">{refusalText(action.error)}</Alert>,
        cancel: (
          <Button variant="secondary" onClick={onClose}>
            {t("feed.cancel")}
          </Button>
        ),
        primary: (
          <Button
            variant={danger ? "danger" : "primary"}
            loading={action.isPending}
            onClick={() => {
              action.mutate(undefined, { onSuccess: onDone });
            }}
          >
            {confirm}
          </Button>
        ),
      }}
    />
  );
}
