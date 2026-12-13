import { problemTypes, type EnabledSsoProvider, type SignInMethods } from "@nothomealone/contracts";
import { Alert, Button, Dialog, PasswordInput } from "@nothomealone/design-system";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { setSignInConfirmer } from "../api/client.ts";
import { useConfirmSignIn } from "../api/session.ts";
import { useOwnSignInMethods } from "../api/sign-in-methods.ts";
import { useStartSsoConfirm } from "../api/sso.ts";
import { commonErrorKey, problemTypeOf } from "./errors.ts";
import { usePasswordRevealLabels } from "./password-reveal-labels.ts";
import { safeNextPath } from "./safe-path.ts";
import { SsoProviderButtons } from "./sso-provider-buttons.tsx";

type Answer = (confirmed: boolean) => void;

/** The enabled providers of the member's linked sign-ins, each once. */
function linkedProvidersOf(methods: SignInMethods): EnabledSsoProvider[] {
  const providers = new Map<string, EnabledSsoProvider>();
  for (const method of methods.methods) {
    if (method.kind !== "sso" || !method.link.providerEnabled) continue;
    const { providerId: id, providerKind: kind, providerName: name } = method.link;
    providers.set(id, { id, kind, name });
  }
  return [...providers.values()];
}

/**
 * Asks for the member's password when a request needs a recent sign-in, or has them sign in again
 * with one of their linked providers, which leaves the page and comes back to it confirmed (a
 * member without a password has only that). The API client waits for the answer: confirmed, it
 * sends the request once more; cancelled, the request fails as it was. The Dialog stays mounted,
 * so closing it returns focus to where the member was.
 */
export function ConfirmSignInDialog() {
  const { t } = useTranslation();
  const formId = useId();
  const passwordField = useRef<HTMLInputElement>(null);
  const revealLabels = usePasswordRevealLabels();
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  const [password, setPassword] = useState("");
  const confirm = useConfirmSignIn();
  const startSso = useStartSsoConfirm();
  const here = useLocation({ select: (location) => location.href });
  const open = answer !== undefined;
  const methods = useOwnSignInMethods({ enabled: open });
  // Until the methods are known, or if they can't be, the password is asked as before.
  const hasPassword =
    !methods.isSuccess || methods.data.methods.some((method) => method.kind === "password");
  const providers = methods.isSuccess ? linkedProvidersOf(methods.data) : [];

  useEffect(() => {
    let pending: Answer | undefined;
    const removeConfirmer = setSignInConfirmer(
      () =>
        new Promise<boolean>((resolve) => {
          pending = resolve;
          setAnswer(() => (confirmed: boolean) => {
            pending = undefined;
            setAnswer(undefined);
            resolve(confirmed);
          });
        }),
    );
    return () => {
      removeConfirmer();
      pending?.(false);
    };
  }, []);

  /** Answers the waiting request and clears the dialog for the next one. */
  function finish(confirmed: boolean) {
    answer?.(confirmed);
    setPassword("");
    confirm.reset();
    startSso.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password === "") return;
    startSso.reset();
    confirm.mutate(password, {
      onSuccess: () => {
        finish(true);
      },
    });
  }

  const error =
    confirm.error === null
      ? undefined
      : problemTypeOf(confirm.error) === problemTypes.signInFailed
        ? t("confirmSignIn.wrongPassword")
        : t(commonErrorKey(confirm.error));
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor =
    startSso.isPending || startSso.isSuccess ? startSso.variables.providerId : undefined;

  return (
    <Dialog
      open={open}
      title={hasPassword ? t("confirmSignIn.title") : t("confirmSignIn.ssoTitle")}
      description={hasPassword ? t("confirmSignIn.body") : t("confirmSignIn.ssoBody")}
      closeLabel={t("confirmSignIn.close")}
      {...(hasPassword ? { initialFocus: passwordField } : {})}
      onClose={() => {
        finish(false);
      }}
      actions={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              finish(false);
            }}
          >
            {t("confirmSignIn.cancel")}
          </Button>
          {hasPassword ? (
            <Button
              type="submit"
              form={formId}
              loading={confirm.isPending}
              disabled={leavingFor !== undefined}
            >
              {t("confirmSignIn.confirm")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {hasPassword ? (
          <form id={formId} onSubmit={submit} noValidate>
            <PasswordInput
              ref={passwordField}
              label={t("confirmSignIn.password")}
              autoComplete="current-password"
              revealLabels={revealLabels}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
              error={error}
            />
          </form>
        ) : null}
        <SsoProviderButtons
          providers={providers}
          label={(provider) => t("confirmSignIn.withProvider", { name: provider.name })}
          pendingId={leavingFor}
          disabled={confirm.isPending}
          divider={hasPassword}
          onPick={(provider) => {
            confirm.reset();
            startSso.mutate({ providerId: provider.id, returnTo: safeNextPath(here) });
          }}
        />
        {!hasPassword && providers.length === 0 ? (
          <Alert tone="warning">{t("confirmSignIn.noWay")}</Alert>
        ) : null}
        {startSso.error === null ? null : (
          <Alert tone="danger">{t(commonErrorKey(startSso.error))}</Alert>
        )}
      </div>
    </Dialog>
  );
}
