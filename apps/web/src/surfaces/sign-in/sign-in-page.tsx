import {
  problemTypes,
  totpCodeSchema,
  type SecondFactorMethod,
  type SecondFactorPending,
} from "@nothomealone/contracts";
import { Alert, Button, Checkbox, Input, PasswordInput } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  rememberSecondFactorPending,
  useSession,
  useSignIn,
  useSignOut,
  useVerifySecondFactor,
} from "../../api/session.ts";
import { useEnabledSsoProviders, useStartSsoSignIn } from "../../api/sso.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { safeNextPath } from "../../shell/safe-path.ts";
import { TotpCodeInput } from "../../shell/second-factor/totp-fields.tsx";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
import { SsoProviderButtons } from "../../shell/sso-provider-buttons.tsx";
import { useSsoCallbackError } from "../../shell/sso-callback-error.ts";

export interface SignInSearch {
  /** The page to go back to once signed in. */
  readonly next?: string;
}

export function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  const next = search["next"];
  return typeof next === "string" ? { next } : {};
}

/**
 * Sign-in: the username and password, or an enabled SSO provider; then, for a member with a second
 * factor, a code from their authenticator app or a recovery code. The signed-out session holds a
 * sign-in waiting for its code, so a reload stays on the code step, as does coming back from a
 * provider.
 */
export function SignInPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const signOut = useSignOut();
  const [username, setUsername] = useState("");
  // The code step ended without signing in: too many wrong codes, or too long.
  const [expired, setExpired] = useState(false);
  const pending = session.data?.signedIn === false ? session.data.secondFactorPending : null;

  if (pending !== null) {
    return (
      <SecondFactorStep
        pending={pending}
        onCancel={() => {
          setExpired(false);
          rememberSecondFactorPending(queryClient, null);
          // Signing out clears the challenge's cookie, so a reload doesn't bring the code step back.
          signOut.mutate();
        }}
        onExpired={() => {
          setExpired(true);
          rememberSecondFactorPending(queryClient, null);
        }}
      />
    );
  }
  return (
    <PasswordStep
      username={username}
      onUsernameChange={setUsername}
      expired={expired}
      onSubmit={() => {
        setExpired(false);
      }}
    />
  );
}

interface PasswordStepProps {
  readonly username: string;
  readonly onUsernameChange: (username: string) => void;
  /** Whether a sign-in's code step just ended, so the member starts again here. */
  readonly expired: boolean;
  readonly onSubmit: () => void;
}

function PasswordStep({ username, onUsernameChange, expired, onSubmit }: PasswordStepProps) {
  const { t } = useTranslation("accounts");
  const { next } = useSearch({ from: "/sign-in" });
  const navigate = useNavigate();
  const signIn = useSignIn();
  const revealLabels = usePasswordRevealLabels();
  const [password, setPassword] = useState("");
  const [sharedDevice, setSharedDevice] = useState(false);
  const [checked, setChecked] = useState(false);
  const providers = useEnabledSsoProviders();
  const startSso = useStartSsoSignIn();
  // The provider's sign-in came back refused.
  const ssoFailed = useSsoCallbackError(["sign-in-failed"]) !== undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (username.trim() === "" || password === "") return;
    onSubmit();
    startSso.reset();
    signIn.mutate(
      { username: username.trim(), password, sharedDevice },
      {
        onSuccess: (result) => {
          // Otherwise the signed-out session now holds the challenge, and the code step shows.
          if (result.signedIn) void navigate({ href: safeNextPath(next), replace: true });
        },
      },
    );
  }

  const error =
    signIn.error !== null
      ? problemTypeOf(signIn.error) === problemTypes.signInFailed
        ? t("signIn.failed")
        : t(commonErrorKey(signIn.error), { ns: "common" })
      : startSso.error !== null
        ? t(commonErrorKey(startSso.error), { ns: "common" })
        : // Said until the member tries again.
          ssoFailed && signIn.isIdle && startSso.isIdle
          ? t("signIn.ssoFailed")
          : undefined;
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor =
    startSso.isPending || startSso.isSuccess ? startSso.variables.providerId : undefined;

  return (
    <SignedOutCard title={t("signIn.title")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {expired && error === undefined ? (
          <Alert tone="warning">{t("signIn.secondFactor.expired")}</Alert>
        ) : null}
        <Input
          label={t("fields.username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            onUsernameChange(event.target.value);
          }}
          error={checked && username.trim() === "" ? t("validation.usernameRequired") : undefined}
        />
        <PasswordInput
          label={t("fields.password")}
          autoComplete="current-password"
          revealLabels={revealLabels}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          error={checked && password === "" ? t("validation.password") : undefined}
        />
        <Checkbox
          label={t("signIn.sharedDevice.label")}
          description={t("signIn.sharedDevice.hint")}
          checked={sharedDevice}
          onChange={setSharedDevice}
        />
        {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          fullWidth
          loading={signIn.isPending}
          disabled={leavingFor !== undefined}
        >
          {t("signIn.submit")}
        </Button>
      </form>
      <SsoProviderButtons
        providers={providers.data?.providers ?? []}
        label={(provider) => t("signIn.withProvider", { name: provider.name })}
        pendingId={leavingFor}
        disabled={signIn.isPending}
        onPick={(provider) => {
          signIn.reset();
          startSso.mutate({
            providerId: provider.id,
            sharedDevice,
            returnTo: next === undefined ? undefined : safeNextPath(next),
          });
        }}
      />
    </SignedOutCard>
  );
}

interface SecondFactorStepProps {
  readonly pending: SecondFactorPending;
  /** Back to the password step, as the member chose. */
  readonly onCancel: () => void;
  /** Back to the password step, as the challenge ended. */
  readonly onExpired: () => void;
}

function SecondFactorStep({ pending, onCancel, onExpired }: SecondFactorStepProps) {
  const { t } = useTranslation("accounts");
  const { next } = useSearch({ from: "/sign-in" });
  const navigate = useNavigate();
  const verify = useVerifySecondFactor();
  const [method, setMethod] = useState<SecondFactorMethod>(
    pending.methods.includes("totp") ? "totp" : "recovery-code",
  );
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [checked, setChecked] = useState(false);
  const otherMethod: SecondFactorMethod = method === "totp" ? "recovery-code" : "totp";

  const codeValid = totpCodeSchema.safeParse(code).success;
  const recoveryCodeValid = recoveryCode.trim() !== "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (method === "totp" ? !codeValid : !recoveryCodeValid) return;
    verify.mutate(
      method === "totp"
        ? { method: "totp", code }
        : { method: "recovery-code", code: recoveryCode.trim() },
      {
        onSuccess: () => {
          void navigate({ href: safeNextPath(next), replace: true });
        },
        onError: (error) => {
          // The 5th wrong code voids the sign-in, as does the challenge running out.
          if (problemTypeOf(error) === problemTypes.signInRequired) onExpired();
          else if (method === "totp") {
            // The emptied field starts afresh, saying nothing until the next try.
            setCode("");
            setChecked(false);
          }
        },
      },
    );
  }

  function switchMethod() {
    setMethod(otherMethod);
    setChecked(false);
    verify.reset();
  }

  const wrongCode = problemTypeOf(verify.error) === problemTypes.secondFactorFailed;
  const fieldError =
    method === "totp"
      ? checked && !codeValid && !wrongCode
        ? t("signIn.secondFactor.codeRequired")
        : wrongCode
          ? t("signIn.secondFactor.wrongCode")
          : undefined
      : checked && !recoveryCodeValid
        ? t("signIn.secondFactor.recoveryCodeRequired")
        : wrongCode
          ? t("signIn.secondFactor.wrongRecoveryCode")
          : undefined;
  const formError =
    verify.error === null || wrongCode
      ? undefined
      : t(commonErrorKey(verify.error), { ns: "common" });

  return (
    <SignedOutCard
      title={t("signIn.secondFactor.title")}
      description={
        method === "totp"
          ? t("signIn.secondFactor.totpIntro")
          : t("signIn.secondFactor.recoveryCodeIntro")
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {method === "totp" ? (
          <TotpCodeInput
            label={t("signIn.secondFactor.codeLabel")}
            value={code}
            onChange={(value) => {
              setCode(value);
              verify.reset();
            }}
            error={fieldError}
            focusOnMount
          />
        ) : (
          <Input
            label={t("signIn.secondFactor.recoveryCodeLabel")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={recoveryCode}
            onChange={(event) => {
              setRecoveryCode(event.target.value);
              verify.reset();
            }}
            hint={t("signIn.secondFactor.recoveryCodeHint")}
            error={fieldError}
          />
        )}
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <Button type="submit" variant="accent" size="lg" fullWidth loading={verify.isPending}>
          {t("signIn.secondFactor.submit")}
        </Button>
        {pending.methods.includes(otherMethod) ? (
          <Button variant="secondary" fullWidth disabled={verify.isPending} onClick={switchMethod}>
            {otherMethod === "totp"
              ? t("signIn.secondFactor.useTotp")
              : t("signIn.secondFactor.useRecoveryCode")}
          </Button>
        ) : null}
        <Button variant="ghost" fullWidth disabled={verify.isPending} onClick={onCancel}>
          {t("signIn.secondFactor.cancel")}
        </Button>
      </form>
    </SignedOutCard>
  );
}
