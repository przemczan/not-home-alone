import { problemTypes, type EnabledSsoProvider, type SignInMethods } from "@nothomealone/contracts";
import {
  Alert,
  breakpointQueries,
  Button,
  Dialog,
  Drawer,
  FormDialog,
  Icon,
  PasswordInput,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { setSignInConfirmer } from "../api/client.ts";
import { passkeysSupported } from "../api/passkey-ceremony.ts";
import { useConfirmSignIn, useConfirmSignInWithPasskey } from "../api/session.ts";
import { useOwnSignInMethods } from "../api/sign-in-methods.ts";
import { useStartSsoConfirm } from "../api/sso.ts";
import { commonErrorKey, passkeyErrorKey, problemTypeOf } from "./errors.ts";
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
 * Asks for the member's password when a request needs a recent sign-in, or for one of their
 * passkeys, or has them sign in again with one of their linked providers, which leaves the page and
 * comes back to it confirmed (a member without a password has only the others). The API client
 * waits for the answer: confirmed, it sends the request once more; cancelled, the request fails as
 * it was. It is a FormDialog (a sheet on phones) while the password is asked, and stays mounted,
 * so closing it returns focus to where the member was. It opens once the member's sign-in methods
 * are known, so it never turns from one kind of dialog into the other while open.
 */
export function ConfirmSignInDialog() {
  const { t } = useTranslation();
  const passwordField = useRef<HTMLInputElement>(null);
  const revealLabels = usePasswordRevealLabels();
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  const wide = useMediaQuery(breakpointQueries.md);
  const confirm = useConfirmSignIn();
  const confirmWithPasskey = useConfirmSignInWithPasskey();
  const startSso = useStartSsoConfirm();
  const [passkeys] = useState(passkeysSupported);
  const here = useLocation({ select: (location) => location.href });
  const asked = answer !== undefined;
  const methods = useOwnSignInMethods({ enabled: asked });
  const open = asked && !methods.isPending;
  // If the methods can't be known, the password is asked as before.
  const hasPassword =
    !methods.isSuccess || methods.data.methods.some((method) => method.kind === "password");
  const providers = methods.isSuccess ? linkedProvidersOf(methods.data) : [];
  const hasPasskey =
    methods.isSuccess && methods.data.methods.some((method) => method.kind === "passkey");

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
    setChecked(false);
    confirm.reset();
    confirmWithPasskey.reset();
    startSso.reset();
  }

  function confirmByPasskey() {
    confirm.reset();
    startSso.reset();
    confirmWithPasskey.mutate(undefined, {
      onSuccess: (session) => {
        // Null: the member closed the browser's prompt, so the dialog stays for another way.
        if (session !== null) finish(true);
      },
    });
  }

  function submit() {
    setChecked(true);
    // Busy with another way, the password waits; an empty one asks nothing of the server.
    if (password === "" || leavingFor !== undefined || confirmWithPasskey.isPending) return;
    startSso.reset();
    confirmWithPasskey.reset();
    confirm.mutate(password, {
      onSuccess: () => {
        finish(true);
      },
    });
  }

  const wrongPassword =
    confirm.error !== null && problemTypeOf(confirm.error) === problemTypes.signInFailed;
  const passwordError = wrongPassword
    ? t("confirmSignIn.wrongPassword")
    : checked && password === ""
      ? t("confirmSignIn.passwordRequired")
      : undefined;
  // Any other failure is the server's, above the actions.
  const formError =
    confirm.error === null || wrongPassword ? null : (
      <Alert tone="danger">{t(commonErrorKey(confirm.error))}</Alert>
    );
  // Leaving for the provider: its button spins until the page goes.
  const leavingFor =
    startSso.isPending || startSso.isSuccess ? startSso.variables.providerId : undefined;
  const passkeyError =
    confirmWithPasskey.error === null ? undefined : t(passkeyErrorKey(confirmWithPasskey.error));
  const description = hasPassword
    ? t("confirmSignIn.body")
    : !hasPasskey
      ? t("confirmSignIn.ssoBody")
      : providers.length === 0
        ? t("confirmSignIn.passkeyBody")
        : t("confirmSignIn.passkeyOrSsoBody");
  const title = hasPassword ? t("confirmSignIn.title") : t("confirmSignIn.ssoTitle");

  function close() {
    finish(false);
  }

  // The other ways: a passkey, then the linked sign-ins, under an "or" after the password.
  const alternatives = (
    <>
      {hasPassword && (hasPasskey || providers.length > 0) ? <OrLine /> : null}
      {hasPasskey ? (
        <div className="flex flex-col gap-3">
          <Button
            variant="secondary"
            fullWidth
            iconLeft={<Icon name="key-round" size={14} />}
            loading={confirmWithPasskey.isPending}
            disabled={!passkeys || confirm.isPending || leavingFor !== undefined}
            onClick={confirmByPasskey}
          >
            {t("confirmSignIn.withPasskey")}
          </Button>
          {passkeys ? null : <Alert tone="warning">{t("passkeys.unsupported")}</Alert>}
          {passkeyError === undefined ? null : <Alert tone="danger">{passkeyError}</Alert>}
        </div>
      ) : null}
      <SsoProviderButtons
        providers={providers}
        label={(provider) => t("confirmSignIn.withProvider", { name: provider.name })}
        pendingId={leavingFor}
        disabled={confirm.isPending || confirmWithPasskey.isPending}
        divider={!hasPassword && hasPasskey}
        onPick={(provider) => {
          confirm.reset();
          confirmWithPasskey.reset();
          startSso.mutate({ providerId: provider.id, returnTo: safeNextPath(here) });
        }}
      />
      {!hasPassword && !hasPasskey && providers.length === 0 ? (
        <Alert tone="warning">{t("confirmSignIn.noWay")}</Alert>
      ) : null}
      {startSso.error === null ? null : (
        <Alert tone="danger">{t(commonErrorKey(startSso.error))}</Alert>
      )}
    </>
  );

  // Without a password there is nothing to submit: the other ways are buttons, so no form, but a
  // dialog from 768px and a sheet below it all the same, as a FormDialog opens.
  if (!hasPassword) {
    const shared = {
      open,
      title,
      description,
      closeLabel: t("confirmSignIn.close"),
      onClose: close,
    };
    const cancel = (
      <Button variant="secondary" fullWidth={!wide} onClick={close}>
        {t("confirmSignIn.cancel")}
      </Button>
    );
    const body = <div className="flex flex-col gap-4">{alternatives}</div>;
    return wide ? (
      <Dialog {...shared} actions={cancel} className="w-form">
        {body}
      </Dialog>
    ) : (
      <Drawer {...shared} placement="bottom" footer={cancel}>
        {body}
      </Drawer>
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={title}
      description={description}
      primary={{ label: t("confirmSignIn.confirm"), loading: confirm.isPending }}
      cancelLabel={t("confirmSignIn.cancel")}
      closeLabel={t("confirmSignIn.close")}
      initialFocus={passwordField}
      error={formError}
      onSubmit={submit}
    >
      <PasswordInput
        ref={passwordField}
        label={t("confirmSignIn.password")}
        autoComplete="current-password"
        revealLabels={revealLabels}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          if (wrongPassword) confirm.reset();
        }}
        error={passwordError}
      />
      {alternatives}
    </FormDialog>
  );
}

/** The "or" between the password and the other ways to confirm. */
function OrLine() {
  const { t } = useTranslation("accounts");
  return (
    <p className="m-0 flex items-center gap-3 type-body-sm text-subtle-foreground">
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      {t("sso.or")}
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </p>
  );
}
