import { Alert, Button, Card, Dialog, type ButtonProps } from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A section's heading, its actions in a Card one under another, and what an action answered. */
export function SectionGroup({
  title,
  after,
  children,
}: {
  readonly title: string;
  readonly after?: ReactNode;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
        {title}
      </h2>
      <Card padding="none">
        <div className="flex min-w-0 flex-col">{children}</div>
      </Card>
      {after}
    </section>
  );
}

interface ActionProps {
  /** What the action does, as the row's heading. */
  readonly title: string;
  readonly description: string;
  /** The button that opens the confirmation. */
  readonly action: string;
  readonly variant?: ButtonProps["variant"];
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly confirmAction: string;
  readonly danger?: boolean;
  readonly pending: boolean;
  /** Why it failed, shown under the row once the confirmation closes. */
  readonly error: string | undefined;
  /** Opening the confirmation clears the last error. */
  readonly onOpen: () => void;
  /**
   * What confirming does: runs the action, given the function that closes the confirmation; or a
   * form in the confirmation, by its id, which its confirm button submits.
   */
  readonly confirm:
    | { readonly run: (close: () => void) => void }
    | { readonly formId: string; readonly renderForm: (close: () => void) => ReactNode };
}

/** One action, such as on a member or on the own account: a row with its button, which asks to confirm before it runs. */
export function ConfirmedAction({
  title,
  description,
  action,
  variant = "secondary",
  confirmTitle,
  confirmBody,
  confirmAction,
  danger = false,
  pending,
  error,
  onOpen,
  confirm,
}: ActionProps) {
  const { t } = useTranslation("accounts");
  const [confirming, setConfirming] = useState(false);

  function close() {
    setConfirming(false);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 border-b border-solid border-border px-4 py-4 last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <h3 className="m-0 type-body font-semibold text-foreground">{title}</h3>
          <p className="m-0 type-body-sm text-muted-foreground">{description}</p>
        </div>
        <Button
          variant={variant}
          loading={pending && !confirming}
          onClick={() => {
            onOpen();
            setConfirming(true);
          }}
        >
          {action}
        </Button>
      </div>
      {error === undefined || confirming ? null : <Alert tone="danger">{error}</Alert>}
      <Dialog
        open={confirming}
        {...(danger ? { tone: "danger" } : {})}
        title={confirmTitle}
        description={confirmBody}
        closeLabel={t("members.confirm.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("members.confirm.cancel")}
            </Button>
            {"run" in confirm ? (
              <Button
                variant={danger ? "danger" : "primary"}
                loading={pending}
                onClick={() => {
                  confirm.run(close);
                }}
              >
                {confirmAction}
              </Button>
            ) : (
              <Button
                type="submit"
                form={confirm.formId}
                variant={danger ? "danger" : "primary"}
                loading={pending}
              >
                {confirmAction}
              </Button>
            )}
          </>
        }
      >
        {"renderForm" in confirm ? confirm.renderForm(close) : null}
      </Dialog>
    </div>
  );
}
