import {
  DEFAULT_INVITATION_LIFETIME_IN_DAYS,
  invitationLifetimesInDays,
  problemTypes,
  roles,
  type CreatedInvitation,
  type Invitation,
  type InvitationLifetimeInDays,
  type Role,
} from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, RadioGroup } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInvitation, useInvitations, useRevokeInvitation } from "../../api/invitations.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { LinkCard } from "./link-card.tsx";

/**
 * Members › Invitations, for an admin: make a single-use link that lets someone join with a role,
 * and revoke the open ones.
 */
export function InvitationsSection() {
  const { t } = useTranslation("accounts");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {t("members.invitations.title")}
        </h2>
        <p className="m-0 type-body-sm text-muted-foreground">{t("members.invitations.intro")}</p>
      </div>
      <InvitationForm />
      <OpenInvitations />
    </section>
  );
}

function InvitationForm() {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  const createInvitation = useCreateInvitation();
  const [role, setRole] = useState<Role>("child");
  const [lifetime, setLifetime] = useState<InvitationLifetimeInDays>(
    DEFAULT_INVITATION_LIFETIME_IN_DAYS,
  );
  const [created, setCreated] = useState<CreatedInvitation | undefined>(undefined);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The last link goes as soon as another invitation is made.
    setCreated(undefined);
    createInvitation.mutate({ role, lifetimeInDays: lifetime }, { onSuccess: setCreated });
  }

  const error = createInvitation.error;
  const errorType = problemTypeOf(error);
  const formError =
    error === null
      ? undefined
      : errorType === problemTypes.forbidden
        ? t("members.invitations.forbidden")
        : errorType === problemTypes.recentSignInRequired
          ? t("members.invitations.confirmNeeded")
          : t(commonErrorKey(error), { ns: "common" });

  return (
    <>
      <Card>
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
          <RadioGroup
            label={t("members.invitations.role")}
            name="invitation-role"
            value={role}
            onChange={(value) => {
              const choice = roles.find((candidate) => candidate === value);
              if (choice !== undefined) setRole(choice);
            }}
            options={roles.map((choice) => ({ value: choice, label: t(`roles.${choice}`) }))}
          />
          <RadioGroup
            label={t("members.invitations.lifetime")}
            name="invitation-lifetime"
            direction="row"
            value={String(lifetime)}
            onChange={(value) => {
              const choice = invitationLifetimesInDays.find((days) => String(days) === value);
              if (choice !== undefined) setLifetime(choice);
            }}
            options={invitationLifetimesInDays.map((days) => ({
              value: String(days),
              label: t("members.invitations.days", { count: days }),
            }))}
          />
          {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
          <div>
            <Button type="submit" loading={createInvitation.isPending}>
              {t("members.invitations.submit")}
            </Button>
          </div>
        </form>
      </Card>
      {created === undefined ? null : (
        <LinkCard
          key={created.url}
          title={t("members.invitations.link.title")}
          body={t("members.invitations.link.body", {
            role: t(`roles.${created.invitation.role}`),
            expiresAt: formatMoment(created.invitation.expiresAt),
          })}
          label={t("members.invitations.link.label")}
          url={created.url}
        />
      )}
    </>
  );
}

function OpenInvitations() {
  const { t } = useTranslation("accounts");
  const headingId = useId();
  const invitations = useInvitations();
  const revoke = useRevokeInvitation();
  const [revoking, setRevoking] = useState<Invitation | undefined>(undefined);

  function close() {
    setRevoking(undefined);
  }

  const revokeError =
    revoke.error === null
      ? undefined
      : problemTypeOf(revoke.error) === problemTypes.recentSignInRequired
        ? t("members.invitations.revoke.confirmNeeded")
        : problemTypeOf(revoke.error) === problemTypes.notFound
          ? t("members.invitations.revoke.gone")
          : t(commonErrorKey(revoke.error), { ns: "common" });
  const list = invitations.data?.invitations ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 id={headingId} className="m-0 type-label text-foreground">
        {t("members.invitations.open")}
      </h3>
      {invitations.isError ? (
        <Alert tone="danger">{t("members.invitations.loadFailed")}</Alert>
      ) : null}
      {revokeError === undefined ? null : <Alert tone="danger">{revokeError}</Alert>}
      {invitations.isSuccess && list.length === 0 ? (
        <p className="m-0 type-body-sm text-muted-foreground">{t("members.invitations.empty")}</p>
      ) : null}
      {list.length === 0 ? null : (
        <Card padding="none">
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {list.map((invitation) => (
              <InvitationRow
                key={invitation.id}
                invitation={invitation}
                onRevoke={() => {
                  revoke.reset();
                  setRevoking(invitation);
                }}
              />
            ))}
          </ul>
        </Card>
      )}
      <Dialog
        open={revoking !== undefined}
        tone="danger"
        title={t("members.invitations.revoke.title")}
        description={t("members.invitations.revoke.body")}
        closeLabel={t("members.confirm.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("members.confirm.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={revoke.isPending}
              onClick={() => {
                if (revoking === undefined) return;
                revoke.mutate(revoking.id, { onSettled: close });
              }}
            >
              {t("members.invitations.revoke.confirm")}
            </Button>
          </>
        }
      />
    </div>
  );
}

function InvitationRow({
  invitation,
  onRevoke,
}: {
  readonly invitation: Invitation;
  readonly onRevoke: () => void;
}) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  return (
    <li className="flex min-h-row min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-2 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold text-foreground">
          {t("members.invitations.joinsAs", { role: t(`roles.${invitation.role}`) })}
        </span>
        <span className="type-body-sm text-subtle-foreground">
          {t("members.invitations.expires", { expiresAt: formatMoment(invitation.expiresAt) })}
        </span>
      </span>
      <Button variant="danger-ghost" onClick={onRevoke}>
        {t("members.invitations.revoke.action")}
      </Button>
    </li>
  );
}
