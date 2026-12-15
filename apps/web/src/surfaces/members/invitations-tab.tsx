import { problemTypes, type Invitation, type Member } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  useToast,
} from "@nothomealone/design-system";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRevokeInvitation } from "../../api/invitations.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";

/**
 * Members › Invitations, for an admin: the open invitations, each to revoke, and the way to make
 * one (Add member's "Invite with a link").
 */
export function InvitationsTab({
  invitations,
  members,
  onInvite,
}: {
  readonly invitations: UseQueryResult<{ readonly invitations: readonly Invitation[] }>;
  /** The family, which names who made each invitation. */
  readonly members: readonly Member[];
  readonly onInvite: () => void;
}) {
  const { t } = useTranslation("accounts");

  if (invitations.isPending) {
    return (
      <Card padding="none">
        <LoadingState label={t("members.invitations.loading")} />
      </Card>
    );
  }
  if (invitations.isError) {
    return (
      <ErrorState
        title={t("members.invitations.loadFailed")}
        description={t("members.loadFailedHint")}
        retryLabel={t("members.tryAgain")}
        retrying={invitations.isFetching}
        onRetry={() => {
          void invitations.refetch();
        }}
      />
    );
  }
  const list = invitations.data.invitations;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="m-0 type-body text-muted-foreground">{t("members.invitations.intro")}</p>
      {list.length === 0 ? (
        <EmptyState
          icon="mail"
          title={t("members.invitations.empty")}
          description={t("members.invitations.emptyBody")}
          action={
            <Button iconLeft={<Icon name="link" size={14} />} onClick={onInvite}>
              {t("members.add.way.invite")}
            </Button>
          }
        />
      ) : (
        <OpenInvitations list={list} members={members} />
      )}
    </div>
  );
}

function OpenInvitations({
  list,
  members,
}: {
  readonly list: readonly Invitation[];
  readonly members: readonly Member[];
}) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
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

  return (
    <>
      {revokeError === undefined ? null : <Alert tone="danger">{revokeError}</Alert>}
      <Card padding="none">
        <ul aria-label={t("members.tabs.invitations")} className="m-0 flex list-none flex-col p-0">
          {list.map((invitation) => (
            <InvitationRow
              key={invitation.id}
              invitation={invitation}
              maker={members.find((member) => member.id === invitation.createdBy)}
              onRevoke={() => {
                revoke.reset();
                setRevoking(invitation);
              }}
            />
          ))}
        </ul>
      </Card>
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
                revoke.mutate(revoking.id, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("members.invitations.revoke.done") });
                  },
                  onSettled: close,
                });
              }}
            >
              {t("members.invitations.revoke.confirm")}
            </Button>
          </>
        }
      />
    </>
  );
}

function InvitationRow({
  invitation,
  maker,
  onRevoke,
}: {
  readonly invitation: Invitation;
  /** Who made it, while they are still a member. */
  readonly maker: Member | undefined;
  readonly onRevoke: () => void;
}) {
  const { t } = useTranslation("accounts");
  const formatMoment = useFormatMoment();
  const when = {
    expiresAt: formatMoment(invitation.expiresAt),
    createdAt: formatMoment(invitation.createdAt),
  };
  return (
    <li className="flex min-h-16 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-solid border-border py-2.5 pr-2 pl-3 last:border-b-0">
      <span
        aria-hidden="true"
        className="grid size-10 flex-none place-items-center rounded-md bg-brand-subtle text-brand-subtle-foreground"
      >
        <Icon name="mail" size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold text-foreground">
          {t("members.invitations.joinsAs", { role: t(`roles.${invitation.role}`) })}
        </span>
        <span className="type-body-sm text-subtle-foreground">
          {maker === undefined
            ? t("members.invitations.expiresNoMaker", when)
            : t("members.invitations.expires", { ...when, name: maker.displayName })}
        </span>
      </span>
      {/* On phones under the text, its label lined up with it; from 768px at the row's end. */}
      <div className="flex flex-none basis-full pl-10 md:basis-auto md:pl-0">
        <Button variant="danger-ghost" onClick={onRevoke}>
          {t("members.invitations.revoke.action")}
        </Button>
      </div>
    </li>
  );
}
