import { emailSchema, problemTypes, type Profile, type SsoLink } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  FormDialog,
  Input,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeOwnEmail,
  useSendEmailConfirmation,
  useTakeLinkedEmail,
} from "../../api/profile.ts";
import { useOwnSignInMethods } from "../../api/sign-in-methods.ts";
import { ActionRow } from "../action-section.tsx";
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { useFormatMoment } from "../format-moment.ts";

/** What the card says after a change: a link went out, or why it didn't. */
interface Notice {
  readonly tone: "success" | "warning";
  readonly text: string;
}

/**
 * The member's own optional email (docs/accounts-and-access/decisions/0027-confirmed-email.md): a
 * row with the confirmed address and "Change" (or "Add email"), which opens the form in a dialog;
 * under it the address waiting for its link, with Confirm or Send again and Cancel; and the
 * verified emails of their linked sign-ins, each to use at once. Saving, cancelling and using a
 * linked email ask for their password first when they haven't signed in recently (the
 * confirm-sign-in dialog of the shell), and then run again.
 */
export function EmailCard({ profile }: { readonly profile: Profile }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const send = useSendEmailConfirmation();
  const cancel = useChangeOwnEmail();
  const takeLinked = useTakeLinkedEmail();
  const methods = useOwnSignInMethods();
  const busy = send.isPending || cancel.isPending || takeLinked.isPending;

  // A linked sign-in's email its provider verified, other than the confirmed one.
  const offers = (methods.data?.methods ?? []).flatMap((method) =>
    method.kind === "sso" &&
    method.link.emailVerified &&
    method.link.email !== null &&
    method.link.email.toLowerCase() !== profile.email
      ? [{ ...method.link, email: method.link.email }]
      : [],
  );

  function resetAll() {
    send.reset();
    cancel.reset();
    takeLinked.reset();
    setNotice(undefined);
  }

  const pendingError =
    send.error !== null
      ? sendError(send.error, profile.pendingEmail?.address ?? "", t)
      : cancel.error !== null
        ? emailError(cancel.error, t)
        : undefined;

  return (
    <Card title={t("profile.email.title")} padding="none">
      <ActionRow
        title={profile.email ?? t("profile.email.none")}
        description={t("profile.email.rowHint")}
        button={
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              resetAll();
              setOpen(true);
            }}
          >
            {profile.email === null ? t("profile.email.add") : t("profile.email.change")}
          </Button>
        }
      >
        {/* Mounted only while open, so it starts from the saved address each time. */}
        {open ? (
          <EmailDialog
            profile={profile}
            onNotice={setNotice}
            onClose={() => {
              setOpen(false);
            }}
          />
        ) : null}
      </ActionRow>
      {profile.pendingEmail === null ? null : (
        <PendingRow
          profile={profile}
          pendingEmail={profile.pendingEmail}
          busy={busy}
          sending={send.isPending}
          cancelling={cancel.isPending}
          error={pendingError}
          onSend={() => {
            resetAll();
            send.mutate(undefined, {
              onSuccess: (sent) => {
                if (sent.pendingEmail === null) return;
                setNotice({
                  tone: "success",
                  text: t("profile.email.linkSent", { email: sent.pendingEmail.address }),
                });
              },
            });
          }}
          onCancel={() => {
            resetAll();
            // The confirmed email typed again drops the waiting one; without one, null does.
            cancel.mutate(profile.email, {
              onSuccess: () => {
                toast.show({ tone: "success", title: t("profile.email.pendingCancelled") });
              },
            });
          }}
        />
      )}
      {offers.map((link) => (
        <LinkedEmailRow
          key={link.id}
          link={link}
          busy={busy}
          using={takeLinked.isPending && takeLinked.variables === link.id}
          error={
            takeLinked.error !== null && takeLinked.variables === link.id
              ? linkedError(takeLinked.error, t)
              : undefined
          }
          onUse={() => {
            resetAll();
            takeLinked.mutate(link.id, {
              onSuccess: (changed) => {
                toast.show({
                  tone: "success",
                  title: t("profile.email.linkedUsed", { email: changed.email ?? "" }),
                });
              },
            });
          }}
        />
      ))}
      {notice === undefined ? null : (
        <div className="px-4 py-4">
          <Alert
            tone={notice.tone}
            closeLabel={t("profile.email.dismiss")}
            onClose={() => {
              setNotice(undefined);
            }}
          >
            {notice.text}
          </Alert>
        </div>
      )}
    </Card>
  );
}

interface PendingRowProps {
  readonly profile: Profile;
  readonly pendingEmail: NonNullable<Profile["pendingEmail"]>;
  /** Something of the card runs: its buttons wait. */
  readonly busy: boolean;
  readonly sending: boolean;
  readonly cancelling: boolean;
  readonly error: string | undefined;
  readonly onSend: () => void;
  readonly onCancel: () => void;
}

/**
 * The address waiting for its link, marked "Not confirmed": Confirm sends its first link, or Send
 * again a new one while a link is open, and Cancel drops it. While no mail server is set, no link
 * can go, and the row says an admin must set one up.
 */
function PendingRow({
  profile,
  pendingEmail,
  busy,
  sending,
  cancelling,
  error,
  onSend,
  onCancel,
}: PendingRowProps) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  const unavailableId = useId();
  const available = profile.emailConfirmationAvailable;
  const { address, linkExpiresAt } = pendingEmail;
  return (
    <div className="flex min-w-0 flex-col gap-3 border-b border-solid border-border px-4 py-4 last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="m-0 type-body font-semibold break-words text-foreground">{address}</h3>
            <Badge tone="warning">{t("profile.email.notConfirmed")}</Badge>
          </div>
          <p className="m-0 type-body-sm text-muted-foreground">
            {linkExpiresAt === null
              ? t("profile.email.pendingNoLink")
              : t("profile.email.pendingLinkOpen", { time: formatMoment(linkExpiresAt) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            loading={sending}
            disabled={!available || (busy && !sending)}
            aria-describedby={available ? undefined : unavailableId}
            onClick={onSend}
          >
            {linkExpiresAt === null ? t("profile.email.confirm") : t("profile.email.sendAgain")}
          </Button>
          <Button
            variant="ghost"
            loading={cancelling}
            disabled={busy && !cancelling}
            onClick={onCancel}
          >
            {t("profile.email.cancelPending")}
          </Button>
        </div>
      </div>
      {available ? null : (
        <p id={unavailableId} className="m-0 type-body-sm break-words text-subtle-foreground">
          {t("profile.email.unavailable")}
        </p>
      )}
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </div>
  );
}

interface LinkedEmailRowProps {
  readonly link: SsoLink & { readonly email: string };
  readonly busy: boolean;
  readonly using: boolean;
  readonly error: string | undefined;
  readonly onUse: () => void;
}

/** A linked sign-in's verified email, to make the account's own without a link. */
function LinkedEmailRow({ link, busy, using, error, onUse }: LinkedEmailRowProps) {
  const { t } = useTranslation("accounts");
  return (
    <ActionRow
      title={link.email}
      description={t("profile.email.linkedHint", { provider: link.providerName })}
      error={error}
      button={
        <Button variant="secondary" loading={using} disabled={busy && !using} onClick={onUse}>
          {t("profile.email.useLinked", { email: link.email, provider: link.providerName })}
        </Button>
      }
    />
  );
}

function EmailDialog({
  profile,
  onNotice,
  onClose,
}: {
  readonly profile: Profile;
  /** What the card says once the dialog closes: the link sent, or why it wasn't. */
  readonly onNotice: (notice: Notice) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const changeEmail = useChangeOwnEmail();
  const [email, setEmail] = useState(profile.email ?? "");
  const [checked, setChecked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // Remove spins its own button; Save spins only for a saved address.
  const removing = changeEmail.isPending && changeEmail.variables === null;

  const trimmed = email.trim().toLowerCase();
  const valid = trimmed === "" || emailSchema.safeParse(trimmed).success;

  function save(newEmail: string | null) {
    changeEmail.reset();
    // Nothing to change: the confirmed email again, with nothing waiting to drop.
    if (newEmail === profile.email && profile.pendingEmail === null) {
      onClose();
      return;
    }
    changeEmail.mutate(newEmail, {
      onSuccess: (saved) => {
        if (newEmail === null) {
          toast.show({ tone: "success", title: t("profile.email.removed") });
        } else if (saved.pendingEmail?.address !== newEmail) {
          // The confirmed email typed again dropped the waiting one.
          toast.show({
            tone: "success",
            title:
              newEmail === profile.email
                ? t("profile.email.pendingCancelled")
                : t("profile.email.saved"),
          });
        } else {
          const { address, linkExpiresAt } = saved.pendingEmail;
          onNotice(
            linkExpiresAt === null
              ? { tone: "warning", text: t("profile.email.linkNotSet", { email: address }) }
              : { tone: "success", text: t("profile.email.linkSent", { email: address }) },
          );
        }
        onClose();
      },
      onError: (error) => {
        // The email waits all the same; only its link didn't go.
        if (newEmail === null || problemTypeOf(error) !== problemTypes.emailSendingFailed) return;
        onNotice({ tone: "warning", text: t("profile.email.sendingFailed", { email: newEmail }) });
        onClose();
      },
    });
  }

  function submit() {
    if (changeEmail.isPending) return;
    setChecked(true);
    if (!valid) return;
    save(trimmed === "" ? null : trimmed);
  }

  const errorType = problemTypeOf(changeEmail.error);
  const fieldError =
    checked && !valid
      ? t("profile.email.invalid")
      : errorType === problemTypes.emailTaken
        ? t("profile.email.taken")
        : errorType === problemTypes.validationFailed
          ? t("profile.email.invalid")
          : undefined;
  const formError =
    changeEmail.error === null || fieldError !== undefined
      ? undefined
      : emailError(changeEmail.error, t);

  return (
    <FormDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("profile.email.dialogTitle")}
      primary={{ label: t("profile.email.save"), loading: changeEmail.isPending && !removing }}
      cancelLabel={t("profile.email.cancel")}
      closeLabel={t("profile.email.close")}
      destructive={
        profile.email === null ? undefined : (
          <Button
            variant="danger-ghost"
            loading={removing}
            disabled={changeEmail.isPending}
            onClick={() => {
              setChecked(false);
              save(null);
            }}
          >
            {t("profile.email.remove")}
          </Button>
        )
      }
      error={formError === undefined ? undefined : <Alert tone="danger">{formError}</Alert>}
      initialFocus={field}
      onSubmit={submit}
    >
      <Field
        label={t("profile.email.label")}
        optional={t("profile.email.optional")}
        hint={t("profile.email.hint")}
        error={fieldError}
      >
        <Input
          ref={field}
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            // The server's verdict was on the address as it was.
            if (changeEmail.isError) changeEmail.reset();
          }}
        />
      </Field>
    </FormDialog>
  );
}

/** Why changing the email failed, beyond what its field says. */
function emailError(error: Error, t: TFunction<"accounts">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.recentSignInRequired:
      return t("profile.email.confirmNeeded");
    case problemTypes.rateLimited:
      return t("profile.email.rateLimited");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** Why a new confirmation link to `address` didn't go. */
function sendError(error: Error, address: string, t: TFunction<"accounts">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.emailSendingFailed:
      return t("profile.email.sendingFailed", { email: address });
    case problemTypes.emailNotSet:
      return t("profile.email.unavailable");
    case problemTypes.noPendingEmail:
      return t("profile.email.noPending");
    case problemTypes.rateLimited:
      return t("profile.email.rateLimited");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** Why a linked sign-in's email couldn't become the member's. */
function linkedError(error: Error, t: TFunction<"accounts">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.linkedEmailUnusable:
      return t("profile.email.linkedUnusable");
    case problemTypes.emailTaken:
      return t("profile.email.linkedTaken");
    default:
      return emailError(error, t);
  }
}
