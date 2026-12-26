import {
  problemTypes,
  returnToSchema,
  totpCodeSchema,
  type SecondFactorMethod,
  type SecondFactorPending,
} from "@nothomealone/contracts";
import { Alert, Button, Checkbox, Icon, Input, PasswordInput } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  cancelPasskeyCeremony,
  passkeyAutofillSupported,
  passkeysSupported,
} from "../../api/passkey-ceremony.ts";
import {
  passkeyFromAutofill,
  rememberSecondFactorPending,
  usePasskeySecondFactor,
  useSession,
  useSignIn,
  useSignInWithPasskey,
  useSignOut,
  useVerifySecondFactor,
} from "../../api/session.ts";
import { useEnabledSsoProviders, useStartSsoSignIn } from "../../api/sso.ts";
import { commonErrorKey, passkeyErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { connectAssistantPath } from "../../shell/guard.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { safeNextPath } from "../../shell/safe-path.ts";
import { TotpCodeInput } from "../../shell/second-factor/totp-fields.tsx";
import {
  SignedOutActions,
  SignedOutAlternatives,
  SignedOutCard,
  SignedOutForm,
} from "../../shell/signed-out-card.tsx";
import { SsoProviderButtons } from "../../shell/sso-provider-buttons.tsx";
import { useSsoCallbackError } from "../../shell/sso-callback-error.ts";
import { useFieldValidation } from "../../shell/use-field-validation.ts";

export interface SignInSearch {
  /** The page to go back to once signed in. */
  readonly next?: string;
}

export function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  const next = search["next"];
  return typeof next === "string" ? { next } : {};
}

/**
 * The page to come back to from a provider: `next`, when the server takes it. One it would refuse,
 * such as an app sign-in link with a very long state, is left out, so signing in still works and
 * comes back home.
 */
function ssoReturnTo(next: string | undefined): string | undefined {
  if (next === undefined) return undefined;
  const path = safeNextPath(next);
  return returnToSchema.safeParse(path).success ? path : undefined;
}

/** Whether the member signs in to let an assistant connect; which one is known only afterwards. */
function leadsToConnecting(next: string | undefined): boolean {
  return next !== undefined && safeNextPath(next).startsWith(`${connectAssistantPath}?`);
}

/**
 * Sign-in: the username and password, a passkey (from its button, or offered in the username
 * field's autofill), or an enabled SSO provider; then, for a member whose sign-in asks for a second
 * step, a passkey, a code from their authenticator app or a recovery code. A passkey alone never
 * asks for one. The signed-out session holds a sign-in waiting for its second step, so a reload
 * stays on it, as does coming back from a provider.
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
  const validation = useFieldValidation<"username" | "password">();
  const providers = useEnabledSsoProviders();
  const startSso = useStartSsoSignIn();
  const passkeySignIn = useSignInWithPasskey();
  const [passkeys] = useState(passkeysSupported);
  const passkeyHintId = useId();
  // Whether the username field offers the member's passkeys too, once the browser says it can.
  const [autofill, setAutofill] = useState(false);
  // Read when the member picks a passkey in autofill, which may be long after the offer started.
  const sharedDeviceRef = useRef(sharedDevice);
  // The provider's sign-in came back refused.
  const ssoFailed = useSsoCallbackError(["sign-in-failed"]) !== undefined;

  useEffect(() => {
    sharedDeviceRef.current = sharedDevice;
  }, [sharedDevice]);

  useEffect(() => {
    let active = true;
    async function check() {
      const supported = await passkeyAutofillSupported();
      if (active && supported) setAutofill(true);
    }
    void check();
    return () => {
      active = false;
    };
  }, []);

  // Offered once the field says `webauthn`; the passkey button's own ceremony takes its place,
  // and leaving the page ends it.
  const { mutate: signInWithPasskey } = passkeySignIn;
  useEffect(() => {
    let active = true;
    async function offer() {
      if (!autofill) return;
      let response;
      try {
        response = await passkeyFromAutofill();
      } catch {
        // Autofill is only an offer: the member signs in another way.
        return;
      }
      if (!active || response === null) return;
      signInWithPasskey(
        { response, sharedDevice: sharedDeviceRef.current },
        {
          onSuccess: (session) => {
            if (session !== null) void navigate({ href: safeNextPath(next), replace: true });
          },
        },
      );
    }
    void offer();
    return () => {
      active = false;
      if (autofill) cancelPasskeyCeremony();
    };
  }, [autofill, navigate, next, signInWithPasskey]);

  function withPasskey() {
    onSubmit();
    signIn.reset();
    startSso.reset();
    passkeySignIn.mutate(
      { sharedDevice },
      {
        onSuccess: (session) => {
          if (session !== null) void navigate({ href: safeNextPath(next), replace: true });
        },
      },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    validation.checkAll(["username", "password"]);
    if (username.trim() === "" || password === "") return;
    onSubmit();
    startSso.reset();
    passkeySignIn.reset();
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
      : passkeySignIn.error !== null
        ? problemTypeOf(passkeySignIn.error) === problemTypes.signInFailed
          ? t("signIn.passkeyFailed")
          : t(passkeyErrorKey(passkeySignIn.error), { ns: "common" })
        : startSso.error !== null
          ? t(commonErrorKey(startSso.error), { ns: "common" })
          : // Said until the member tries again.
            ssoFailed && signIn.isIdle && startSso.isIdle && passkeySignIn.isIdle
            ? t("signIn.ssoFailed")
            : undefined;
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor =
    startSso.isPending || startSso.isSuccess ? startSso.variables.providerId : undefined;

  return (
    <SignedOutCard
      title={t("signIn.title")}
      description={leadsToConnecting(next) ? t("connectAssistant.signIn") : undefined}
    >
      <SignedOutForm
        formRef={validation.formRef}
        busy={signIn.isPending || passkeySignIn.isPending || leavingFor !== undefined}
        onSubmit={submit}
      >
        {expired && error === undefined ? (
          <Alert tone="warning">{t("signIn.secondFactor.expired")}</Alert>
        ) : null}
        <Input
          label={t("fields.username")}
          autoComplete={autofill ? "username webauthn" : "username"}
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            onUsernameChange(event.target.value);
            validation.changed("username");
          }}
          onBlur={() => {
            validation.blurred("username");
          }}
          error={
            validation.shows("username") && username.trim() === ""
              ? t("validation.usernameRequired")
              : undefined
          }
        />
        <PasswordInput
          label={t("fields.password")}
          autoComplete="current-password"
          revealLabels={revealLabels}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            validation.changed("password");
          }}
          onBlur={() => {
            validation.blurred("password");
          }}
          error={
            validation.shows("password") && password === "" ? t("validation.password") : undefined
          }
        />
        <Checkbox
          label={t("signIn.sharedDevice.label")}
          description={t("signIn.sharedDevice.hint")}
          checked={sharedDevice}
          onChange={setSharedDevice}
        />
        <SignedOutActions
          error={error}
          primary={
            <Button type="submit" size="lg" loading={signIn.isPending}>
              {t("signIn.submit")}
            </Button>
          }
        />
      </SignedOutForm>
      <SignedOutAlternatives label={t("signIn.otherWays")}>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          iconLeft={<Icon name="key-round" size={16} />}
          loading={passkeySignIn.isPending}
          disabled={!passkeys || signIn.isPending || leavingFor !== undefined}
          aria-describedby={passkeys ? undefined : passkeyHintId}
          onClick={withPasskey}
        >
          {t("signIn.withPasskey")}
        </Button>
        {passkeys ? null : (
          <p id={passkeyHintId} className="m-0 text-center type-caption text-subtle-foreground">
            {t("signIn.passkeyUnsupported")}
          </p>
        )}
        <SsoProviderButtons
          providers={providers.data?.providers ?? []}
          label={(provider) => t("signIn.withProvider", { name: provider.name })}
          pendingId={leavingFor}
          disabled={signIn.isPending || passkeySignIn.isPending}
          divider={false}
          onPick={(provider) => {
            signIn.reset();
            passkeySignIn.reset();
            startSso.mutate({
              providerId: provider.id,
              sharedDevice,
              returnTo: ssoReturnTo(next),
            });
          }}
        />
      </SignedOutAlternatives>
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

/** The second step's ways the code form shows; a passkey has its own button. */
type CodeMethod = Exclude<SecondFactorMethod, "passkey">;

/** The ways the member may answer, in the order their buttons show. */
const methodOrder = ["passkey", "totp", "recovery-code"] as const satisfies SecondFactorMethod[];

function SecondFactorStep({ pending, onCancel, onExpired }: SecondFactorStepProps) {
  const { t } = useTranslation("accounts");
  const { next } = useSearch({ from: "/sign-in" });
  const navigate = useNavigate();
  const verify = useVerifySecondFactor();
  const withPasskey = usePasskeySecondFactor();
  const [passkeys] = useState(passkeysSupported);
  // A member without an app starts with their passkey, if they have one, before a recovery code.
  const [method, setMethod] = useState<SecondFactorMethod>(
    pending.methods.includes("totp")
      ? "totp"
      : pending.methods.includes("passkey")
        ? "passkey"
        : "recovery-code",
  );
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const validation = useFieldValidation<"code" | "recoveryCode">();
  const otherMethods = methodOrder.filter(
    (candidate) => candidate !== method && pending.methods.includes(candidate),
  );

  const codeValid = totpCodeSchema.safeParse(code).success;
  const recoveryCodeValid = recoveryCode.trim() !== "";
  const busy = verify.isPending || withPasskey.isPending;

  function signedIn() {
    void navigate({ href: safeNextPath(next), replace: true });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (method === "passkey") {
      proveWithPasskey();
      return;
    }
    validation.checkAll([method === "totp" ? "code" : "recoveryCode"]);
    if (method === "totp" ? !codeValid : !recoveryCodeValid) return;
    withPasskey.reset();
    verify.mutate(
      method === "totp"
        ? { method: "totp", code }
        : { method: "recovery-code", code: recoveryCode.trim() },
      {
        onSuccess: signedIn,
        onError: (error) => {
          // The 5th wrong code voids the sign-in, as does the challenge running out.
          if (problemTypeOf(error) === problemTypes.signInRequired) onExpired();
          else if (method === "totp") {
            // The emptied field starts afresh, saying only that the code was wrong.
            setCode("");
            validation.forget(["code"]);
            validation.focusFirstError();
          } else validation.focusFirstError();
        },
      },
    );
  }

  /** Proves the sign-in with one of the member's passkeys, from whichever way is showing. */
  function proveWithPasskey() {
    verify.reset();
    withPasskey.mutate(undefined, {
      onSuccess: (session) => {
        if (session !== null) signedIn();
      },
      onError: (error) => {
        if (problemTypeOf(error) === problemTypes.signInRequired) onExpired();
      },
    });
  }

  function switchMethod(to: CodeMethod) {
    setMethod(to);
    validation.forget(["code", "recoveryCode"]);
    verify.reset();
    withPasskey.reset();
  }

  const wrongCode = problemTypeOf(verify.error) === problemTypes.secondFactorFailed;
  const fieldError =
    method === "totp"
      ? validation.shows("code") && !codeValid && !wrongCode
        ? t("signIn.secondFactor.codeRequired")
        : wrongCode
          ? t("signIn.secondFactor.wrongCode")
          : undefined
      : validation.shows("recoveryCode") && !recoveryCodeValid
        ? t("signIn.secondFactor.recoveryCodeRequired")
        : wrongCode
          ? t("signIn.secondFactor.wrongRecoveryCode")
          : undefined;
  const formError =
    withPasskey.error !== null
      ? t(passkeyErrorKey(withPasskey.error), { ns: "common" })
      : verify.error === null || wrongCode
        ? undefined
        : t(commonErrorKey(verify.error), { ns: "common" });

  return (
    <SignedOutCard
      title={
        method === "passkey"
          ? t("signIn.secondFactor.passkeyTitle")
          : t("signIn.secondFactor.title")
      }
      description={
        method === "totp"
          ? t("signIn.secondFactor.totpIntro")
          : method === "passkey"
            ? t("signIn.secondFactor.passkeyIntro")
            : t("signIn.secondFactor.recoveryCodeIntro")
      }
    >
      <SignedOutForm formRef={validation.formRef} busy={busy} onSubmit={submit}>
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
        ) : method === "recovery-code" ? (
          <Input
            label={t("signIn.secondFactor.recoveryCodeLabel")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={recoveryCode}
            onChange={(event) => {
              setRecoveryCode(event.target.value);
              verify.reset();
              validation.changed("recoveryCode");
            }}
            onBlur={() => {
              validation.blurred("recoveryCode");
            }}
            hint={t("signIn.secondFactor.recoveryCodeHint")}
            error={fieldError}
          />
        ) : null}
        {pending.methods.includes("passkey") && !passkeys ? (
          <Alert tone="warning">{t("signIn.secondFactor.passkeyUnsupported")}</Alert>
        ) : null}
        <SignedOutActions
          error={formError}
          far={
            <Button variant="ghost" onClick={onCancel}>
              {t("signIn.secondFactor.cancel")}
            </Button>
          }
          primary={
            method === "passkey" ? (
              <Button
                type="submit"
                size="lg"
                iconLeft={<Icon name="key-round" size={16} />}
                loading={withPasskey.isPending}
                disabled={!passkeys}
              >
                {t("signIn.secondFactor.usePasskey")}
              </Button>
            ) : (
              <Button type="submit" size="lg" loading={verify.isPending}>
                {t("signIn.secondFactor.submit")}
              </Button>
            )
          }
        />
      </SignedOutForm>
      {otherMethods.length === 0 ? null : (
        <SignedOutAlternatives label={t("signIn.otherWays")}>
          {otherMethods.map((other) =>
            other === "passkey" ? (
              <Button
                key={other}
                variant="secondary"
                fullWidth
                iconLeft={<Icon name="key-round" size={16} />}
                loading={withPasskey.isPending}
                disabled={!passkeys || verify.isPending}
                onClick={proveWithPasskey}
              >
                {t("signIn.secondFactor.usePasskey")}
              </Button>
            ) : (
              <Button
                key={other}
                variant="secondary"
                fullWidth
                iconLeft={<Icon name={other === "totp" ? "smartphone" : "shield"} size={16} />}
                disabled={busy}
                onClick={() => {
                  switchMethod(other);
                }}
              >
                {other === "totp"
                  ? t("signIn.secondFactor.useTotp")
                  : t("signIn.secondFactor.useRecoveryCode")}
              </Button>
            ),
          )}
        </SignedOutAlternatives>
      )}
    </SignedOutCard>
  );
}
