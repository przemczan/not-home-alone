import type { IssuedSetupLink, Member, SignedInMember } from "@nothomealone/contracts";
import { PasswordInput, useToast } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type ComponentType, type FormEvent } from "react";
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
import { ConfirmedAction, SectionGroup } from "../../shell/action-section.tsx";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { actionError } from "./member-section-parts.tsx";
import { mayManage, mayManageProfile, mayMarkAdmin } from "./permissions.ts";
import { PermissionsSection } from "./permissions-section.tsx";
import { ProfileSection } from "./profile-section.tsx";
import { SetupLinkCard } from "./setup-link-card.tsx";
import { SsoLinksSection } from "./sso-links-section.tsx";

/** What a section of the member's page is given: who looks, at whom, and the modules' surfaces. */
export interface MemberSectionProps {
  readonly viewer: SignedInMember;
  readonly member: Member;
  /** The modules' web surfaces, whose navigation labels name the modules. */
  readonly surfaces: readonly WebSurface[];
}

/**
 * One section of the member's page. The page shows, in this order, every section whose `shows`
 * holds for the viewer and the member.
 */
export interface MemberSection {
  /** Unique among the sections. */
  readonly key: string;
  /** Whether the viewer sees the section for this member: only what they may do there. */
  readonly shows: (viewer: SignedInMember, member: Member) => boolean;
  readonly Component: ComponentType<MemberSectionProps>;
}

export const memberSections: readonly MemberSection[] = [
  // The member's own profile, with their email and language, is on Account › Profile.
  {
    key: "profile",
    shows: (viewer, member) => viewer.id !== member.id && mayManageProfile(viewer, member),
    Component: ProfileSection,
  },
  // What they may do in each module: after who they are, before how they sign in.
  { key: "permissions", shows: mayManage, Component: PermissionsSection },
  { key: "sign-in", shows: mayManage, Component: SignInSection },
  { key: "sso-links", shows: mayManage, Component: SsoLinksSection },
  { key: "access", shows: mayManage, Component: AccessSection },
  { key: "admin", shows: mayMarkAdmin, Component: AdminSection },
  // Last: it ends the member, and with them every section above.
  { key: "remove", shows: mayManage, Component: RemoveSection },
];

/** The sections the viewer sees for the member. */
export function sectionsFor(viewer: SignedInMember, member: Member): readonly MemberSection[] {
  return memberSections.filter((section) => section.shows(viewer, member));
}

function SignInSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  const [issued, setIssued] = useState<IssuedSetupLink | undefined>(undefined);
  return (
    <SectionGroup
      title={t("member.signIn.title")}
      after={
        issued === undefined ? null : (
          <SetupLinkCard key={issued.url} displayName={member.displayName} link={issued} />
        )
      }
    >
      <SetupLinkAction member={member} onIssued={setIssued} />
      <OneTimePasswordAction member={member} />
    </SectionGroup>
  );
}

function AccessSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <SectionGroup title={t("member.access.title")}>
      <EndSessionsAction member={member} />
      <DisableAction member={member} />
    </SectionGroup>
  );
}

function AdminSection({ viewer, member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <SectionGroup title={t("member.admin.title")}>
      <AdminAction member={member} self={viewer.id === member.id} />
    </SectionGroup>
  );
}

function RemoveSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  return (
    <SectionGroup title={t("member.remove.title")}>
      <RemoveAction member={member} />
    </SectionGroup>
  );
}

function SetupLinkAction({
  member,
  onIssued,
}: {
  readonly member: Member;
  readonly onIssued: (link: IssuedSetupLink | undefined) => void;
}) {
  const { t } = useTranslation("accounts");
  const issue = useIssueMemberSetupLink(member.id);
  const { displayName } = member;
  return (
    <ConfirmedAction
      title={t("member.setupLink.title")}
      description={t("member.setupLink.description")}
      action={t("member.setupLink.action")}
      confirmTitle={t("member.setupLink.confirmTitle", { displayName })}
      confirmBody={t("member.setupLink.confirmBody", { displayName })}
      confirmAction={t("member.setupLink.confirm")}
      pending={issue.isPending}
      error={actionError(issue.error, t)}
      onOpen={() => {
        issue.reset();
        // The last link goes as soon as another is asked for.
        onIssued(undefined);
      }}
      confirm={{
        run: (close) => {
          issue.mutate(undefined, {
            onSuccess: (link) => {
              onIssued(link);
            },
            onSettled: close,
          });
        },
      }}
    />
  );
}

function OneTimePasswordAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const formId = useId();
  const toast = useToast();
  const revealLabels = usePasswordRevealLabels();
  const setPassword = useSetOneTimePassword(member.id);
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

  function submit(event: FormEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    setChecked(true);
    if (lengthRejection !== undefined) return;
    setPassword.mutate(password, {
      onSuccess: () => {
        close();
        setPasswordText("");
        setChecked(false);
        toast.show({ tone: "success", title: t("member.oneTimePassword.done", { displayName }) });
      },
      onError: (error) => {
        // A refused password stays in the form to change; any other error shows under the row.
        if (passwordRejectionsOf(error).length === 0) close();
      },
    });
  }

  return (
    <ConfirmedAction
      title={t("member.oneTimePassword.title")}
      description={t("member.oneTimePassword.description")}
      action={t("member.oneTimePassword.action")}
      confirmTitle={t("member.oneTimePassword.confirmTitle", { displayName })}
      confirmBody={t("member.oneTimePassword.confirmBody", { displayName })}
      confirmAction={t("member.oneTimePassword.confirm")}
      pending={setPassword.isPending}
      error={rejections.length > 0 ? undefined : actionError(setPassword.error, t)}
      onOpen={() => {
        setPassword.reset();
        setPasswordText("");
        setChecked(false);
      }}
      confirm={{
        formId,
        renderForm: (close) => (
          <form
            id={formId}
            noValidate
            onSubmit={(event) => {
              submit(event, close);
            }}
          >
            <PasswordInput
              label={t("member.oneTimePassword.label")}
              autoComplete="new-password"
              revealLabels={revealLabels}
              value={password}
              onChange={(event) => {
                setPasswordText(event.target.value);
              }}
              hint={t("passwordHint")}
              error={passwordError}
            />
          </form>
        ),
      }}
    />
  );
}

function EndSessionsAction({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const endSessions = useEndMemberSessions(member.id);
  const { displayName } = member;
  return (
    <ConfirmedAction
      title={t("member.endSessions.title")}
      description={t("member.endSessions.description")}
      action={t("member.endSessions.action")}
      variant="danger-ghost"
      confirmTitle={t("member.endSessions.confirmTitle", { displayName })}
      confirmBody={t("member.endSessions.confirmBody", { displayName })}
      confirmAction={t("member.endSessions.confirm")}
      danger
      pending={endSessions.isPending}
      error={actionError(endSessions.error, t)}
      onOpen={() => {
        endSessions.reset();
      }}
      confirm={{
        run: (close) => {
          endSessions.mutate(undefined, {
            onSuccess: ({ count }) => {
              toast.show({ tone: "success", title: t("member.endSessions.done", { count }) });
            },
            onSettled: close,
          });
        },
      }}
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
  return (
    <ConfirmedAction
      title={t(`${words}.title`)}
      description={t(`${words}.description`)}
      action={t(`${words}.action`)}
      variant={disabled ? "secondary" : "danger-ghost"}
      confirmTitle={t(`${words}.confirmTitle`, { displayName })}
      confirmBody={t(`${words}.confirmBody`, { displayName })}
      confirmAction={t(`${words}.confirm`)}
      danger={!disabled}
      pending={setDisabled.isPending}
      error={actionError(setDisabled.error, t)}
      onOpen={() => {
        setDisabled.reset();
      }}
      confirm={{
        run: (close) => {
          setDisabled.mutate(!disabled, {
            onSuccess: () => {
              toast.show({ tone: "success", title: t(`${words}.done`, { displayName }) });
            },
            onSettled: close,
          });
        },
      }}
    />
  );
}

function AdminAction({ member, self }: { readonly member: Member; readonly self: boolean }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const setAdmin = useSetMemberAdmin(member.id, self);
  const { displayName } = member;
  const words = member.isAdmin ? (self ? "member.unmarkSelf" : "member.unmark") : "member.mark";
  return (
    <ConfirmedAction
      title={t(`${words}.title`)}
      description={t(`${words}.description`, { displayName })}
      action={t(`${words}.action`)}
      variant={member.isAdmin ? "danger-ghost" : "secondary"}
      confirmTitle={t(`${words}.confirmTitle`, { displayName })}
      confirmBody={t(`${words}.confirmBody`, { displayName })}
      confirmAction={t(`${words}.confirm`)}
      danger={member.isAdmin}
      pending={setAdmin.isPending}
      error={actionError(setAdmin.error, t)}
      onOpen={() => {
        setAdmin.reset();
      }}
      confirm={{
        run: (close) => {
          setAdmin.mutate(!member.isAdmin, {
            onSuccess: () => {
              toast.show({ tone: "success", title: t(`${words}.done`, { displayName }) });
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
