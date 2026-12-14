import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type Role,
  type SsoCallbackError,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAcceptInvitation, useInvitation, useJoinWithPasskey } from "../../api/invitations.ts";
import { useEnabledSsoProviders, useStartSsoJoin } from "../../api/sso.ts";
import { CredentialChoice } from "../../shell/credential-choice.tsx";
import { commonErrorKey, passkeyErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { useSsoCallbackError } from "../../shell/sso-callback-error.ts";
import { SsoProviderButtons } from "../../shell/sso-provider-buttons.tsx";
import {
  forgetSsoJoinDraft,
  keepSsoJoinDraft,
  readSsoJoinDraft,
  type SsoJoinDraft,
} from "../../shell/sso-join-draft.ts";

/** Why joining with a provider came back here. */
const joinErrors = [
  "already-linked",
  "invitation-invalid",
  "username-taken",
  "sso-failed",
] as const satisfies readonly SsoCallbackError[];
type JoinError = (typeof joinErrors)[number];

/**
 * Joining the family by an invitation (`/join#<token>`): the invitee picks a username and a display
 * name, then a passkey, a password or an enabled SSO provider, and is signed in with the
 * invitation's role.
 * A failed join with a provider comes back without the link's fragment, so the page takes the
 * token and what was typed from the draft kept before leaving.
 */
export function JoinPage() {
  const { t } = useTranslation("accounts");
  const fromAddress = useTokenFromAddress();
  const [draft] = useState(readSsoJoinDraft);
  const callbackError = useSsoCallbackError(joinErrors);
  const token = fromAddress ?? draft?.token;
  if (token === undefined) {
    return <SignedOutCard title={t("join.noLink.title")} description={t("join.noLink.body")} />;
  }
  // Keyed by the token, so another link starts afresh.
  return (
    <JoinWithInvitation
      key={token}
      token={token}
      draft={draft?.token === token ? draft : undefined}
      callbackError={callbackError}
    />
  );
}

interface JoinWithInvitationProps {
  readonly token: string;
  /** What was typed before leaving for a provider with this invitation. */
  readonly draft: SsoJoinDraft | undefined;
  readonly callbackError: JoinError | undefined;
}

function JoinWithInvitation({ token, draft, callbackError }: JoinWithInvitationProps) {
  const { t } = useTranslation("accounts");
  const invitation = useInvitation(token);
  const [usedUp, setUsedUp] = useState(false);
  const invalid =
    usedUp ||
    callbackError === "invitation-invalid" ||
    problemTypeOf(invitation.error) === problemTypes.invitationInvalid;

  useEffect(() => {
    if (invalid) forgetSsoJoinDraft();
  }, [invalid]);

  if (invalid) {
    return <SignedOutCard title={t("join.invalid.title")} description={t("join.invalid.body")} />;
  }
  if (invitation.isError) {
    return (
      <SignedOutCard title={t("join.title")}>
        <Alert tone="danger">{t(commonErrorKey(invitation.error), { ns: "common" })}</Alert>
      </SignedOutCard>
    );
  }
  if (invitation.isPending) {
    return (
      <SignedOutCard title={t("join.title")}>
        <p className="m-0 type-body text-muted-foreground">{t("join.checking")}</p>
      </SignedOutCard>
    );
  }
  return (
    <JoinForm
      token={token}
      role={invitation.data.role}
      familyName={invitation.data.familyName ?? undefined}
      draft={draft}
      callbackError={callbackError}
      onUsedUp={() => {
        setUsedUp(true);
      }}
    />
  );
}

interface JoinFormProps {
  readonly token: string;
  readonly role: Role;
  readonly familyName: string | undefined;
  readonly draft: SsoJoinDraft | undefined;
  readonly callbackError: Exclude<JoinError, "invitation-invalid"> | undefined;
  readonly onUsedUp: () => void;
}

function JoinForm({ token, role, familyName, draft, callbackError, onUsedUp }: JoinFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const accept = useAcceptInvitation();
  const joinWithPasskey = useJoinWithPasskey();
  const providers = useEnabledSsoProviders();
  const startJoin = useStartSsoJoin();
  const revealLabels = usePasswordRevealLabels();
  const [username, setUsername] = useState(draft?.username ?? "");
  const [displayName, setDisplayName] = useState(draft?.displayName ?? "");
  const [credential, setCredential] = useState<"passkey" | "password">("password");
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  // Joining with a provider checks the names only.
  const [passwordChecked, setPasswordChecked] = useState(false);
  // What the provider's round trip said, until the invitee changes the username or tries again.
  const [shownCallbackError, setShownCallbackError] = useState(callbackError);
  const providerList = providers.data?.providers ?? [];

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    const withPasskey = credential === "passkey";
    if (!withPasskey) setPasswordChecked(true);
    if (!usernameValid || !displayNameValid) return;
    if (!withPasskey && lengthRejection !== undefined) return;
    setShownCallbackError(undefined);
    startJoin.reset();
    accept.reset();
    joinWithPasskey.reset();
    const joining = { token, username: username.trim(), displayName: displayName.trim() };
    const handlers = {
      onSuccess: (session: unknown) => {
        // Null: the invitee closed the browser's prompt, so the form stays as it was.
        if (session !== null) void navigate({ to: "/", replace: true });
      },
      onError: (error: Error) => {
        if (problemTypeOf(error) === problemTypes.invitationInvalid) onUsedUp();
      },
    };
    if (withPasskey) joinWithPasskey.mutate(joining, handlers);
    else accept.mutate({ ...joining, password }, handlers);
  }

  /** Joins with the provider instead of a password, which isn't needed then. */
  function joinWith(providerId: string) {
    setChecked(true);
    if (!usernameValid || !displayNameValid) return;
    setShownCallbackError(undefined);
    accept.reset();
    joinWithPasskey.reset();
    const details = { token, username: username.trim(), displayName: displayName.trim() };
    // Kept for a failed join, which comes back without the link's fragment.
    keepSsoJoinDraft(details);
    startJoin.mutate(
      { ...details, providerId },
      {
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.invitationInvalid) onUsedUp();
        },
      },
    );
  }

  const error = accept.error ?? joinWithPasskey.error ?? startJoin.error;
  const errorType = problemTypeOf(error);
  const rejections = passwordRejectionsOf(error);
  const usernameError =
    checked && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken || shownCallbackError === "username-taken"
        ? t("usernameTaken")
        : undefined;
  const passwordError =
    passwordChecked && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;
  const formError =
    error === null
      ? shownCallbackError === "already-linked" || shownCallbackError === "sso-failed"
        ? t(`join.sso.${shownCallbackError}`)
        : undefined
      : errorType === problemTypes.usernameTaken || errorType === problemTypes.passwordRejected
        ? undefined
        : t(passkeyErrorKey(error), { ns: "common" });
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor =
    startJoin.isPending || startJoin.isSuccess ? startJoin.variables.providerId : undefined;

  return (
    <SignedOutCard
      title={t("join.title")}
      description={t(providerList.length === 0 ? "join.intro" : "join.introWithSso", {
        role: t(`roles.${role}`),
      })}
      familyName={familyName}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("fields.username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            if (shownCallbackError === "username-taken") setShownCallbackError(undefined);
          }}
          hint={t("usernameHint")}
          error={usernameError}
        />
        <Input
          label={t("fields.displayName")}
          autoComplete="name"
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
          }}
          error={checked && !displayNameValid ? t("validation.displayName") : undefined}
        />
        <CredentialChoice
          value={credential}
          onChange={(value) => {
            setCredential(value);
            accept.reset();
            joinWithPasskey.reset();
          }}
        />
        {credential === "password" ? (
          <PasswordInput
            label={t("fields.password")}
            autoComplete="new-password"
            revealLabels={revealLabels}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
            hint={t("passwordHint")}
            error={passwordError}
          />
        ) : null}
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          fullWidth
          loading={accept.isPending || joinWithPasskey.isPending}
          disabled={leavingFor !== undefined}
        >
          {t("join.submit")}
        </Button>
      </form>
      <SsoProviderButtons
        providers={providerList}
        label={(provider) => t("join.withProvider", { name: provider.name })}
        pendingId={leavingFor}
        disabled={accept.isPending || joinWithPasskey.isPending}
        onPick={(provider) => {
          joinWith(provider.id);
        }}
      />
    </SignedOutCard>
  );
}
