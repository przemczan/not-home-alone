import { problemTypes } from "@nothomealone/contracts";
import { Alert, Button, Checkbox, Input, PasswordInput } from "@nothomealone/design-system";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSignIn } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { safeNextPath } from "../../shell/safe-path.ts";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";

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
  const revealLabels = usePasswordRevealLabels();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sharedDevice, setSharedDevice] = useState(false);
  const [checked, setChecked] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (username.trim() === "" || password === "") return;
    signIn.mutate(
      { username: username.trim(), password, sharedDevice },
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
    <SignedOutCard title={t("signIn.title")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("fields.username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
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
        <Button type="submit" variant="accent" size="lg" fullWidth loading={signIn.isPending}>
          {t("signIn.submit")}
        </Button>
      </form>
    </SignedOutCard>
  );
}
