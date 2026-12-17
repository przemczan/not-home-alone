import type { CreatedInvitation, IssuedSetupLink } from "@nothomealone/contracts";
import { Alert, type AlertTone } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { ShownOnceDialog, ShownOnceLink } from "../../shell/shown-once-link.tsx";

interface LinkDialogProps {
  readonly title: string;
  /** Whom to hand it to, and until when it works. */
  readonly body: string;
  readonly url: string;
  /** Shown above the link, such as how emailing it went. */
  readonly notice?: ReactNode;
  readonly onDone: () => void;
}

/**
 * A link shown only this once (a set-up link, an invitation), to copy and hand over. Only Done
 * closes it, so the link isn't lost by accident.
 */
export function LinkDialog({ title, body, url, notice, onDone }: LinkDialogProps) {
  const { t } = useTranslation("accounts");
  return (
    <ShownOnceDialog title={title} doneLabel={t("members.link.done")} onDone={onDone}>
      <div className="flex min-w-0 flex-col gap-4 pb-1">
        <p className="m-0 type-body break-words text-muted-foreground">{body}</p>
        {notice}
        {/* Keyed by the link, so a copy failure never shows against the next one. */}
        <ShownOnceLink
          key={url}
          url={url}
          hideLabel
          messages={{
            label: title,
            copy: t("members.link.copy"),
            copied: t("members.link.copied"),
            copyFailed: t("members.link.copyFailed"),
          }}
        />
        <p className="m-0 type-body-sm text-muted-foreground">{t("members.link.shownOnce")}</p>
      </div>
    </ShownOnceDialog>
  );
}

/** A member's one-time set-up link, to hand over in person. */
export function SetupLinkDialog({
  displayName,
  link,
  onDone,
}: {
  readonly displayName: string;
  readonly link: IssuedSetupLink;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  return (
    <LinkDialog
      title={t("members.link.title", { displayName })}
      body={t("members.link.body", { displayName, expiresAt: formatMoment(link.expiresAt) })}
      url={link.url}
      onDone={onDone}
    />
  );
}

/**
 * An invitation's link, for whoever joins with its role, and how emailing it went. Once `resent`,
 * it also says the link it replaced no longer works.
 */
export function InvitationLinkDialog({
  created,
  resent = false,
  onDone,
}: {
  readonly created: CreatedInvitation;
  readonly resent?: boolean;
  readonly onDone: () => void;
}) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  return (
    <LinkDialog
      title={t("members.invitations.link.title")}
      body={t("members.invitations.link.body", {
        role: t(`roles.${created.invitation.role}`),
        expiresAt: formatMoment(created.invitation.expiresAt),
      })}
      url={created.url}
      notice={<EmailNotice created={created} resent={resent} />}
      onDone={onDone}
    />
  );
}

/**
 * How emailing an invitation went, and whether its link replaced one; nothing for one without an
 * email made just now.
 */
function EmailNotice({
  created,
  resent,
}: {
  readonly created: CreatedInvitation;
  readonly resent: boolean;
}) {
  const { t } = useTranslation("accounts");
  const outcome = emailOutcome(created, t);
  if (outcome === undefined && !resent) return null;
  return (
    <Alert tone={outcome?.tone ?? "info"}>
      {outcome === undefined ? null : <p className="m-0">{outcome.message}</p>}
      {resent ? <p className="m-0">{t("members.invitations.emailing.previousLink")}</p> : null}
    </Alert>
  );
}

function emailOutcome(
  { invitation, email }: CreatedInvitation,
  t: TFunction<"accounts">,
): { readonly tone: AlertTone; readonly message: string } | undefined {
  if (email.status === "none") return undefined;
  if (email.status === "sent") {
    return {
      tone: "success",
      message: t("members.invitations.emailing.sent", { email: invitation.email ?? "" }),
    };
  }
  if (email.status === "not-set") {
    return { tone: "info", message: t("members.invitations.emailing.notSet") };
  }
  return { tone: "warning", message: t(`members.invitations.emailing.failed.${email.reason}`) };
}
