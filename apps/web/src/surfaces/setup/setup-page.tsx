import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type SetupLinkDetails,
} from "@nothomealone/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCompleteSetup, useSetupLink } from "../../api/setup.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { TextField } from "../../shell/text-field.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "./password-rules.ts";

/** The set-up link's token, from the page's fragment (`#<token>`), or undefined without one. */
export function setupTokenFrom(hash: string): string | undefined {
  const token = (hash.startsWith("#") ? hash.slice(1) : hash).trim();
  return token === "" ? undefined : token;
}

/**
 * The set-up link's token, kept in memory only and taken off the address, so it stays out of the
 * history, a bookmark or a shared screen. A link pasted while the page is open changes only the
 * fragment, so the page takes a token from each `hashchange` too. A layout effect, so the address
 * is cleared before the page asks the server anything.
 */
function useSetupTokenFromAddress(): string | undefined {
  const [token, setToken] = useState(() => setupTokenFrom(window.location.hash));
  useLayoutEffect(() => {
    function takeTokenFromAddress() {
      const fromAddress = setupTokenFrom(window.location.hash);
      if (fromAddress === undefined) return;
      setToken(fromAddress);
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", `${pathname}${search}`);
    }
    takeTokenFromAddress();
    window.addEventListener("hashchange", takeTokenFromAddress);
    return () => {
      window.removeEventListener("hashchange", takeTokenFromAddress);
    };
  }, []);
  return token;
}

export function SetupPage() {
  const { t } = useTranslation("accounts");
  const token = useSetupTokenFromAddress();
  if (token === undefined) {
    return <Message title={t("setup.noLink.title")} body={t("setup.noLink.body")} />;
  }
  // Keyed by the token, so another link starts afresh.
  return <SetupWithLink key={token} token={token} />;
}

function SetupWithLink({ token }: { readonly token: string }) {
  const { t } = useTranslation("accounts");
  const link = useSetupLink(token);
  const [linkUsedUp, setLinkUsedUp] = useState(false);

  if (linkUsedUp || problemTypeOf(link.error) === problemTypes.setupLinkInvalid) {
    return <Message title={t("setup.invalid.title")} body={t("setup.invalid.body")} />;
  }
  if (link.isError) return <p role="alert">{t(commonErrorKey(link.error), { ns: "common" })}</p>;
  if (link.isPending) return <p>{t("setup.checking")}</p>;
  return (
    <SetupForm
      token={token}
      details={link.data}
      onLinkUsedUp={() => {
        setLinkUsedUp(true);
      }}
    />
  );
}

function Message({ title, body }: { readonly title: string; readonly body: string }) {
  return (
    <>
      <h1>{title}</h1>
      <p>{body}</p>
    </>
  );
}

interface SetupFormProps {
  readonly token: string;
  readonly details: SetupLinkDetails;
  readonly onLinkUsedUp: () => void;
}

function SetupForm({ token, details, onLinkUsedUp }: SetupFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const completeSetup = useCompleteSetup();
  const firstAdmin = details.purpose === "first-admin";
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);

  const usernameValid = !firstAdmin || usernameSchema.safeParse(username).success;
  const displayNameValid = !firstAdmin || displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!usernameValid || !displayNameValid || lengthRejection !== undefined) return;
    completeSetup.mutate(
      firstAdmin
        ? { token, username: username.trim(), displayName: displayName.trim(), password }
        : { token, password },
      {
        onSuccess: () => {
          void navigate({ to: "/", replace: true });
        },
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.setupLinkInvalid) onLinkUsedUp();
        },
      },
    );
  }

  const error = completeSetup.error;
  const errorType = problemTypeOf(error);
  const rejections = passwordRejectionsOf(error);
  const usernameError = checked && !usernameValid ? t("validation.username") : undefined;
  const passwordError =
    checked && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;
  const formError =
    error === null ||
    errorType === problemTypes.usernameTaken ||
    errorType === problemTypes.passwordRejected
      ? undefined
      : t(commonErrorKey(error), { ns: "common" });

  return (
    <>
      {details.purpose === "first-admin" ? (
        <>
          <h1>{t("setup.firstAdmin.title")}</h1>
          <p>{t("setup.firstAdmin.intro")}</p>
        </>
      ) : (
        <>
          <h1>{t("setup.member.title", { displayName: details.displayName })}</h1>
          <p>{t("setup.member.intro", { username: details.username })}</p>
        </>
      )}
      <form onSubmit={submit} noValidate>
        {firstAdmin ? (
          <>
            <TextField
              label={t("fields.username")}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={setUsername}
              hint={t("usernameHint")}
              error={
                usernameError ??
                (errorType === problemTypes.usernameTaken ? t("usernameTaken") : undefined)
              }
            />
            <TextField
              label={t("fields.displayName")}
              autoComplete="name"
              value={displayName}
              onChange={setDisplayName}
              error={checked && !displayNameValid ? t("validation.displayName") : undefined}
            />
          </>
        ) : null}
        <TextField
          label={t("fields.password")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          hint={t("passwordHint")}
          error={passwordError}
        />
        {formError === undefined ? null : <p role="alert">{formError}</p>}
        <button type="submit" disabled={completeSetup.isPending}>
          {firstAdmin ? t("setup.firstAdmin.submit") : t("setup.member.submit")}
        </button>
      </form>
    </>
  );
}
