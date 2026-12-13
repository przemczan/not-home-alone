import { Alert, Card, CopyField, useToast, type CopyOutcome } from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface LinkCardProps {
  readonly title: ReactNode;
  /** Whom to hand it to, and until when it works. */
  readonly body: string;
  /** The copy field's label. */
  readonly label: string;
  readonly url: string;
}

/**
 * A link shown only this once (a set-up link, an invitation), to copy and hand over. Key it by the
 * link, so a copy failure never shows against the next one.
 */
export function LinkCard({ title, body, label, url }: LinkCardProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);

  function onCopy(outcome: CopyOutcome) {
    setCopyFailed(outcome === "failed");
    if (outcome === "copied") toast.show({ tone: "success", title: t("members.link.copied") });
  }

  return (
    <Card title={<span className="break-words">{title}</span>}>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="m-0 type-body break-words text-fg-2">{body}</p>
        <CopyField
          label={label}
          value={url}
          onCopy={onCopy}
          messages={{
            copy: () => t("members.link.copy"),
            copied: t("members.link.copied"),
            failed: null,
          }}
        />
        {copyFailed ? <Alert tone="danger">{t("members.link.copyFailed")}</Alert> : null}
      </div>
    </Card>
  );
}

/** A moment as "19 December 2026 at 10:00", in the page's language. */
export function useFormatMoment(): (iso: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" });
  return (iso) => format.format(new Date(iso));
}
