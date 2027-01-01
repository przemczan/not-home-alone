import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type Role,
  type SsoCallbackError,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput } from "@nothomealone/design-system";
import { Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { appNavigation } from "../../api/app-sign-in.ts";
import { useAcceptInvitation, useInvitation, useJoinWithPasskey } from "../../api/invitations.ts";
import { useSession } from "../../api/session.ts";
import { useEnabledSsoProviders, useStartSsoJoin } from "../../api/sso.ts";
import { appLink } from "../../shell/app-link.ts";
import { CredentialChoice } from "../../shell/credential-choice.tsx";
import { commonErrorKey, passkeyErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import {
  SignedOutActions,
  SignedOutAlternatives,
  SignedOutCard,
  SignedOutForm,
} from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { useSsoCallbackError } from "../../shell/sso-callback-error.ts";
import { SsoProviderButtons } from "../../shell/sso-provider-buttons.tsx";
import {
  forgetSsoJoinDraft,
  keepSsoJoinDraft,
  readSsoJoinDraft,
  type SsoJoinDraft,
} from "../../shell/sso-join-draft.ts";
import { useFieldValidation } from "../../shell/use-field-validation.ts";

/** Why joining with a provider came back here. */
const joinErrors = [
  "already-linked",
  "invitation-invalid",
  "username-taken",
  "sso-failed",
] as const satisfies readonly SsoCallbackError[];
type JoinError = (typeof joinErrors)[number];

interface JoinSearch {
  /** Joining worked, here or with a provider: the page offers the mobile app before going home. */
  readonly joined?: true;
}

export function validateJoinSearch(search: Record<string, unknown>): JoinSearch {
  return search["joined"] === true ? { joined: true } : {};
}

/**
 * Joining the family by an invitation (`/join#<token>`): the invitee picks a username and a display
 * name, then a passkey, a password or an enabled SSO provider, and is signed in with the
 * invitation's role.
 * A failed join with a provider comes back without the link's fragment, so the page takes the
 * token and what was typed from the draft kept before leaving.
 */
export function JoinPage() {
  const { joined } = useSearch({ from: "/join" });
  const session = useSession();
  // Apart from the invitation, which follows the address: going home would start again with each
  // change of it.
  return joined === true && session.data?.signedIn === true ? <Joined /> : <Invitation />;
}

function Invitation() {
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

/**
 * The new member is signed in: on a phone the page offers the app, which then needs no address
 * typed, and the browser to whoever hasn't got it. Elsewhere it goes home.
 */
function Joined() {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const link = appLink.toThisServer();
  if (link === undefined) return <Navigate to="/" replace />;
  return (
    <SignedOutCard title={t("join.joined.title")} description={t("join.joined.intro")}>
      <div className="flex flex-col gap-4">
        <Button
          size="lg"
          onClick={() => {
            appNavigation.assign(link);
          }}
        >
          {t("join.joined.openInApp")}
        </Button>
        <p className="m-0 type-body-sm text-muted-foreground">{t("join.joined.noApp")}</p>
        <Button
          variant="secondary"
          size="lg"
          onClick={() => {
            void navigate({ to: "/", replace: true });
          }}
        >
          {t("join.joined.continueInBrowser")}
        </Button>
      </div>
    </SignedOutCard>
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
  const validation = useFieldValidation<"username" | "displayName" | "password">();
  // What the provider's round trip said, until the invitee changes the username or tries again.
  const [shownCallbackError, setShownCallbackError] = useState(callbackError);
  const providerList = providers.data?.providers ?? [];

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const withPasskey = credential === "passkey";
    validation.checkAll(
      withPasskey ? ["username", "displayName"] : ["username", "displayName", "password"],
    );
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
        if (session !== null) {
          void navigate({ to: "/join", search: { joined: true }, replace: true });
        }
      },
      onError: (error: Error) => {
        if (problemTypeOf(error) === problemTypes.invitationInvalid) onUsedUp();
        else validation.focusFirstError();
      },
    };
    if (withPasskey) joinWithPasskey.mutate(joining, handlers);
    else accept.mutate({ ...joining, password }, handlers);
  }

  /** Joins with the provider instead of a password, which isn't needed then. */
  function joinWith(providerId: string) {
    // Joining with a provider checks the names only.
    validation.checkAll(["username", "displayName"]);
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
    validation.shows("username") && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken || shownCallbackError === "username-taken"
        ? t("usernameTaken")
        : undefined;
  const passwordError =
    validation.shows("password") && lengthRejection !== undefined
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
      <SignedOutForm
        formRef={validation.formRef}
        busy={accept.isPending || joinWithPasskey.isPending || leavingFor !== undefined}
        onSubmit={submit}
      >
        <Input
          label={t("fields.username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            validation.changed("username");
            if (shownCallbackError === "username-taken") setShownCallbackError(undefined);
            // The server's verdict was on the username as it was.
            if (errorType === problemTypes.usernameTaken) {
              accept.reset();
              joinWithPasskey.reset();
            }
          }}
          onBlur={() => {
            validation.blurred("username");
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
            validation.changed("displayName");
          }}
          onBlur={() => {
            validation.blurred("displayName");
          }}
          error={
            validation.shows("displayName") && !displayNameValid
              ? t("validation.displayName")
              : undefined
          }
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
              validation.changed("password");
              if (rejections.length > 0) accept.reset();
            }}
            onBlur={() => {
              validation.blurred("password");
            }}
            hint={t("passwordHint")}
            error={passwordError}
          />
        ) : null}
        <SignedOutActions
          error={formError}
          primary={
            <Button type="submit" size="lg" loading={accept.isPending || joinWithPasskey.isPending}>
              {t("join.submit")}
            </Button>
          }
        />
      </SignedOutForm>
      {providerList.length === 0 ? null : (
        <SignedOutAlternatives label={t("join.otherWays")}>
          <SsoProviderButtons
            providers={providerList}
            label={(provider) => t("join.withProvider", { name: provider.name })}
            pendingId={leavingFor}
            disabled={accept.isPending || joinWithPasskey.isPending}
            divider={false}
            onPick={(provider) => {
              joinWith(provider.id);
            }}
          />
        </SignedOutAlternatives>
      )}
    </SignedOutCard>
  );
}
