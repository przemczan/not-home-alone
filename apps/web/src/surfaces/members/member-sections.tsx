import {
  problemTypes,
  type IssuedSetupLink,
  type Member,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  PasswordInput,
  useToast,
  type ButtonProps,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useEndMemberSessions,
  useIssueMemberSetupLink,
  useSetMemberAdmin,
  useSetMemberDisabled,
  useSetOneTimePassword,
} from "../../api/member-management.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { mayManage, mayManageProfile, mayMarkAdmin } from "./permissions.ts";
import { ProfileSection } from "./profile-section.tsx";
import { SetupLinkCard } from "./setup-link-card.tsx";

/** What a section of the member's page is given: who looks, and at whom. */
export interface MemberSectionProps {
  readonly viewer: SignedInMember;
  readonly member: Member;
}

/**
 * One section of the member's page. The page shows, in this order, every section whose `shows`
 * holds for the viewer and the member; a later part (permissions) adds its own here.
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
  { key: "sign-in", shows: mayManage, Component: SignInSection },
  { key: "access", shows: mayManage, Component: AccessSection },
  { key: "admin", shows: mayMarkAdmin, Component: AdminSection },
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

/** A section's heading, its actions in a Card one under another, and what an action answered. */
function SectionGroup({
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
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {title}
      </h2>
      <Card padding="none">
        <div className="flex min-w-0 flex-col">{children}</div>
      </Card>
      {after}
    </section>
  );
}

/** The words for a failed action: why the server refused it, or the common words for an error. */
function actionError(error: Error | null, t: TFunction<"accounts">): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.recentSignInRequired:
      return t("member.errors.confirmNeeded");
    case problemTypes.lastAdmin:
      return t("member.errors.lastAdmin");
    case problemTypes.forbidden:
      return t("member.errors.forbidden");
    case problemTypes.notFound:
      return t("member.errors.notFound");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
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

/** One action on the member: a row with its button, which asks to confirm before it runs. */
function ConfirmedAction({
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
          <h3 className="m-0 type-body font-semibold text-fg-1">{title}</h3>
          <p className="m-0 type-body-sm text-fg-2">{description}</p>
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
