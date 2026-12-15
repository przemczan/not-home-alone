import { Alert, Button, Dialog } from "@nothomealone/design-system";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useOnline } from "../../shell/use-online.ts";
import { listErrorText } from "./list-errors.ts";
import { NeedsConnection } from "./needs-connection.tsx";

/**
 * Asks before a change that can't be undone (docs/design-system/spec.md › Feedback): the title as a
 * question, the consequence in a sentence, then Cancel, where focus starts, and the verb. Every such
 * change needs a connection, so offline the verb is disabled and says why.
 */
export function ConfirmDialog({
  open = true,
  destructive = true,
  title,
  body,
  cancelLabel,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  readonly open?: boolean;
  /** False for a change that destroys nothing, such as sharing a list for good. */
  readonly destructive?: boolean;
  readonly title: string;
  readonly body: string;
  readonly cancelLabel: string;
  readonly confirmLabel: string;
  readonly pending: boolean;
  /** Why the change failed, shown in the dialog; null while it hasn't. */
  readonly error: unknown;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      {...(destructive ? { tone: "danger" as const } : {})}
      title={title}
      description={body}
      closeLabel={t("item.close")}
      initialFocus={cancel}
      onClose={onClose}
      actions={
        <>
          <Button ref={cancel} variant="secondary" onClick={onClose}>
            {cancelLabel}
          </Button>
          <NeedsConnection offline={!online}>
            <Button
              variant={destructive ? "danger" : "primary"}
              loading={pending}
              disabled={!online}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </NeedsConnection>
        </>
      }
    >
      {error === null ? null : <Alert tone="danger">{listErrorText(error, t)}</Alert>}
    </Dialog>
  );
}
