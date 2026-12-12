import { problemTypes } from "@nothomealone/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSignIn } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { safeNextPath } from "../../shell/safe-path.ts";
import { TextField } from "../../shell/text-field.tsx";

export interface SignInSearch {
  /** The page to go back to once signed in. */
  readonly next?: string;
}

export function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  const next = search["next"];
  return typeof next === "string" ? { next } : {};
}

export function SignInPage() {
  const { t } = useTranslation("accounts");
  const { next } = useSearch({ from: "/sign-in" });
  const navigate = useNavigate();
  const signIn = useSignIn();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (username.trim() === "" || password === "") return;
    signIn.mutate(
      { username: username.trim(), password },
      {
        onSuccess: () => {
          void navigate({ href: safeNextPath(next), replace: true });
        },
      },
    );
  }

  const error =
    signIn.error === null
      ? undefined
      : problemTypeOf(signIn.error) === problemTypes.signInFailed
        ? t("signIn.failed")
        : t(commonErrorKey(signIn.error), { ns: "common" });

  return (
    <>
      <h1>{t("signIn.title")}</h1>
      <form onSubmit={submit} noValidate>
        <TextField
          label={t("fields.username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={setUsername}
          error={checked && username.trim() === "" ? t("validation.usernameRequired") : undefined}
        />
        <TextField
          label={t("fields.password")}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={checked && password === "" ? t("validation.password") : undefined}
        />
        {error === undefined ? null : <p role="alert">{error}</p>}
        <button type="submit" disabled={signIn.isPending}>
          {t("signIn.submit")}
        </button>
      </form>
    </>
  );
}
