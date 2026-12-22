import type { IssuedSetupLink, Member, SignedInMember } from "@nothomealone/contracts";
import { Button, FormDialog, Icon, PasswordInput, useToast } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import {
  useEndMemberSessions,
  useIssueMemberSetupLink,
  useRemoveMember,
  useSetMemberAdmin,
  useSetMemberDisabled,
  useSetOneTimePassword,
} from "../../api/member-management.ts";
import { membersQueryKey } from "../../api/members.ts";
import { ActionRow, ConfirmedAction } from "../../shell/action-section.tsx";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { SetupLinkDialog } from "./link-dialog.tsx";
import { actionError, MemberCard } from "./member-section-parts.tsx";
import { memberTabs, type MemberTab } from "./paths.ts";
import { mayManage, mayManageProfile, mayMarkAdmin } from "./permissions.ts";
import { PermissionsSection } from "./permissions-section.tsx";
import { ProfileSection } from "./profile-section.tsx";
import { SsoLinksSection } from "./sso-links-section.tsx";

/** What a section of the member's page is given: who looks, at whom, and the modules' surfaces. */
export interface MemberSectionProps {
  readonly viewer: SignedInMember;
  readonly member: Member;
  /** The modules' web surfaces, whose navigation labels name the modules. */
  readonly surfaces: readonly WebSurface[];
}

/**
 * One section of the member's page. Each tab shows, in this order, every one of its sections whose
 * `shows` holds for the viewer and the member.
 */
export interface MemberSection {
  /** Unique among the sections. */
  readonly key: string;
  /** The tab it is on. */
  readonly tab: MemberTab;
  /** Whether the viewer sees the section for this member: only what they may do there. */
  readonly shows: (viewer: SignedInMember, member: Member) => boolean;
  readonly Component: ComponentType<MemberSectionProps>;
}

export const memberSections: readonly MemberSection[] = [
  // The member's own profile, with their email and language, is on Account › Profile.
  {
    key: "profile",
    tab: "profile",
    shows: (viewer, member) => viewer.id !== member.id && mayManageProfile(viewer, member),
    Component: ProfileSection,
  },
  { key: "permissions", tab: "permissions", shows: mayManage, Component: PermissionsSection },
  { key: "password", tab: "sign-in", shows: mayManage, Component: PasswordSection },
  { key: "sso-links", tab: "sign-in", shows: mayManage, Component: SsoLinksSection },
  { key: "sessions", tab: "sign-in", shows: mayManage, Component: SessionsSection },
  {
    key: "account",
    tab: "access",
    shows: (viewer, member) => mayManage(viewer, member) || mayMarkAdmin(viewer, member),
    Component: AccountSection,
  },
  // Last: it ends the member, and with them every section above.
  { key: "remove", tab: "access", shows: mayManage, Component: RemoveSection },
];

/** The sections the viewer sees for the member. */
export function sectionsFor(viewer: SignedInMember, member: Member): readonly MemberSection[] {
  return memberSections.filter((section) => section.shows(viewer, member));
}

/** The tabs the viewer sees for the member, in their order: those with a section to show. */
export function tabsFor(sections: readonly MemberSection[]): readonly MemberTab[] {
  return memberTabs.filter((tab) => sections.some((section) => section.tab === tab));
}

function PasswordSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <MemberCard title={t("member.signIn.password")}>
      <SetupLinkAction member={member} />
      <OneTimePasswordAction member={member} />
    </MemberCard>
  );
}

function SessionsSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <MemberCard title={t("member.signIn.sessions")}>
      <EndSessionsAction member={member} />
    </MemberCard>
  );
}

function AccountSection({ viewer, member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <MemberCard title={t("member.access.account")}>
      {mayManage(viewer, member) ? <DisableAction member={member} /> : null}
      {mayMarkAdmin(viewer, member) ? (
        <AdminAction member={member} self={viewer.id === member.id} />
      ) : null}
    </MemberCard>
  );
}

function RemoveSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <MemberCard title={<span className="text-destructive-text">{t("member.remove.zone")}</span>}>
      <RemoveAction member={member} />
    </MemberCard>
  );
}

/** A new set-up link at once, shown in a dialog to hand over: older links stop working, nothing else. */
function SetupLinkAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const issue = useIssueMemberSetupLink(member.id);
  const [issued, setIssued] = useState<IssuedSetupLink | undefined>(undefined);
  return (
    <ActionRow
      title={t("member.setupLink.title")}
      description={t("member.setupLink.description")}
      error={actionError(issue.error, t)}
      button={
        <Button
          variant="secondary"
          iconLeft={<Icon name="link" size={14} />}
          loading={issue.isPending}
          onClick={() => {
            issue.mutate(undefined, { onSuccess: setIssued });
          }}
        >
          {t("member.setupLink.action")}
        </Button>
      }
    >
      {issued === undefined ? null : (
        <SetupLinkDialog
          displayName={member.displayName}
          link={issued}
          onDone={() => {
            setIssued(undefined);
          }}
        />
      )}
    </ActionRow>
  );
}

function OneTimePasswordAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const revealLabels = usePasswordRevealLabels();
  const setPassword = useSetOneTimePassword(member.id);
  const [open, setOpen] = useState(false);
  const [password, setPasswordText] = useState("");
  const [checked, setChecked] = useState(false);
  const { displayName } = member;
  const lengthRejection = passwordLengthRejection(password);
  const rejections = passwordRejectionsOf(setPassword.error);

  const passwordError =
    checked && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;

  function submit() {
    setChecked(true);
    if (lengthRejection !== undefined) return;
    setPassword.mutate(password, {
      onSuccess: () => {
        setOpen(false);
        toast.show({ tone: "success", title: t("member.oneTimePassword.done", { displayName }) });
      },
      onError: (error) => {
        // A refused password stays in the dialog to change; any other error shows under the row.
        if (passwordRejectionsOf(error).length === 0) setOpen(false);
      },
    });
  }

  return (
    <ActionRow
      title={t("member.oneTimePassword.title")}
      description={t("member.oneTimePassword.description")}
      error={open || rejections.length > 0 ? undefined : actionError(setPassword.error, t)}
      button={
        <Button
          variant="secondary"
          iconLeft={<Icon name="key-round" size={14} />}
          onClick={() => {
            setPassword.reset();
            setPasswordText("");
            setChecked(false);
            setOpen(true);
          }}
        >
          {t("member.oneTimePassword.action")}
        </Button>
      }
    >
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={t("member.oneTimePassword.dialogTitle", { displayName })}
        description={t("member.oneTimePassword.confirmBody", { displayName })}
        primary={{ label: t("member.oneTimePassword.confirm"), loading: setPassword.isPending }}
        cancelLabel={t("members.confirm.cancel")}
        closeLabel={t("members.confirm.close")}
        onSubmit={submit}
      >
        <PasswordInput
          label={t("member.oneTimePassword.label")}
          autoComplete="new-password"
          revealLabels={revealLabels}
          value={password}
          onChange={(event) => {
            setPasswordText(event.target.value);
            // The server's rejection was of the password as it was.
            if (rejections.length > 0) setPassword.reset();
          }}
          hint={t("passwordHint")}
          error={passwordError}
        />
      </FormDialog>
    </ActionRow>
  );
}

function EndSessionsAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const endSessions = useEndMemberSessions(member.id);
  return (
    <ActionRow
      title={t("member.endSessions.title")}
      description={t("member.endSessions.description")}
      error={actionError(endSessions.error, t)}
      button={
        <Button
          variant="secondary"
          iconLeft={<Icon name="log-out" size={14} />}
          loading={endSessions.isPending}
          onClick={() => {
            endSessions.mutate(undefined, {
              onSuccess: ({ count }) => {
                toast.show({ tone: "success", title: t("member.endSessions.done", { count }) });
              },
            });
          }}
        >
          {t("member.endSessions.action")}
        </Button>
      }
    />
  );
}

function DisableAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const setDisabled = useSetMemberDisabled(member.id);
  const { displayName } = member;
  const disabled = member.state === "disabled";
  const words = disabled ? "member.enable" : "member.disable";

  // Disabling is undone by enabling, so both happen at once and offer Undo.
  function change(disable: boolean, undoable: boolean) {
    const done = disable ? "member.disable.done" : "member.enable.done";
    setDisabled.mutate(disable, {
      onSuccess: () => {
        const id = toast.show({
          tone: "success",
          title: t(done, { displayName }),
          ...(undoable
            ? {
                action: (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      toast.dismiss(id);
                      change(!disable, false);
                    }}
                  >
                    {t("member.undo")}
                  </Button>
                ),
              }
            : {}),
        });
      },
    });
  }

  return (
    <ActionRow
      title={t(`${words}.title`)}
      description={t(`${words}.description`)}
      error={actionError(setDisabled.error, t)}
      button={
        <Button
          variant={disabled ? "secondary" : "danger-ghost"}
          loading={setDisabled.isPending}
          onClick={() => {
            change(!disabled, true);
          }}
        >
          {t(`${words}.action`)}
        </Button>
      }
    />
  );
}

function AdminAction({ member, self }: { readonly member: Member; readonly self: boolean }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const setAdmin = useSetMemberAdmin(member.id, self);
  const { displayName } = member;

  if (self && member.isAdmin) return <StopBeingAdminAction member={member} />;

  const words = member.isAdmin ? "member.unmark" : "member.mark";

  // Another Parent's admin mark is undone by setting it back, so it changes at once with Undo.
  function change(admin: boolean, undoable: boolean) {
    const done = admin ? "member.mark.done" : "member.unmark.done";
    setAdmin.mutate(admin, {
      onSuccess: () => {
        const id = toast.show({
          tone: "success",
          title: t(done, { displayName }),
          ...(undoable
            ? {
                action: (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      toast.dismiss(id);
                      change(!admin, false);
                    }}
                  >
                    {t("member.undo")}
                  </Button>
                ),
              }
            : {}),
        });
      },
    });
  }

  return (
    <ActionRow
      title={t(`${words}.title`)}
      description={t(`${words}.description`, { displayName })}
      error={actionError(setAdmin.error, t)}
      button={
        <Button
          variant={member.isAdmin ? "danger-ghost" : "secondary"}
          iconLeft={<Icon name="shield" size={14} />}
          loading={setAdmin.isPending}
          onClick={() => {
            change(!member.isAdmin, true);
          }}
        >
          {t(`${words}.action`)}
        </Button>
      }
    />
  );
}

/**
 * Stopping being an admin yourself asks first: only another admin can undo it, so a toast can't
 * offer Undo.
 */
function StopBeingAdminAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const setAdmin = useSetMemberAdmin(member.id, true);
  return (
    <ConfirmedAction
      title={t("member.unmarkSelf.title")}
      description={t("member.unmarkSelf.description")}
      action={t("member.unmarkSelf.action")}
      variant="danger-ghost"
      confirmTitle={t("member.unmarkSelf.confirmTitle")}
      confirmBody={t("member.unmarkSelf.confirmBody")}
      confirmAction={t("member.unmarkSelf.confirm")}
      danger
      pending={setAdmin.isPending}
      error={actionError(setAdmin.error, t)}
      onOpen={() => {
        setAdmin.reset();
      }}
      confirm={{
        run: (close) => {
          setAdmin.mutate(false, {
            onSuccess: () => {
              toast.show({ tone: "success", title: t("member.unmarkSelf.done") });
            },
            onSettled: close,
          });
        },
      }}
    />
  );
}

function RemoveAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useRemoveMember(member.id);
  const { displayName } = member;
  return (
    <ConfirmedAction
      title={t("member.remove.rowTitle")}
      description={t("member.remove.description")}
      action={t("member.remove.action")}
      variant="danger-ghost"
      confirmTitle={t("member.remove.confirmTitle", { displayName })}
      confirmBody={t("member.remove.confirmBody", { displayName })}
      confirmAction={t("member.remove.confirm")}
      danger
      pending={remove.isPending}
      error={actionError(remove.error, t)}
      onOpen={() => {
        remove.reset();
      }}
      confirm={{
        run: (close) => {
          remove.mutate(undefined, {
            onSuccess: () => {
              toast.show({ tone: "success", title: t("member.remove.done", { displayName }) });
              // Off their page first, which would say they are no longer in the family.
              void navigate({ to: "/members" }).then(() =>
                queryClient.invalidateQueries({ queryKey: membersQueryKey }),
              );
            },
            onError: close,
          });
        },
      }}
    />
  );
}
