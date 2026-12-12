import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type SetupLinkDetails,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCompleteSetup, useSetupLink } from "../../api/setup.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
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
  if (link.isError) {
    return (
      <SignedOutCard title={t("setup.title")}>
        <Alert tone="danger">{t(commonErrorKey(link.error), { ns: "common" })}</Alert>
      </SignedOutCard>
    );
  }
  if (link.isPending) {
    return (
      <SignedOutCard title={t("setup.title")}>
        <p className="m-0 type-body text-fg-2">{t("setup.checking")}</p>
      </SignedOutCard>
    );
  }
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
  return <SignedOutCard title={title} description={body} />;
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
  const revealLabels = usePasswordRevealLabels();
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
    <SignedOutCard
      title={
        details.purpose === "first-admin"
          ? t("setup.firstAdmin.title")
          : t("setup.member.title", { displayName: details.displayName })
      }
      description={
        details.purpose === "first-admin"
          ? t("setup.firstAdmin.intro")
          : t("setup.member.intro", { username: details.username })
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {firstAdmin ? (
          <>
            <Input
              label={t("fields.username")}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
              }}
              hint={t("usernameHint")}
              error={
                usernameError ??
                (errorType === problemTypes.usernameTaken ? t("usernameTaken") : undefined)
              }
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
          </>
        ) : null}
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
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          fullWidth
          loading={completeSetup.isPending}
        >
          {firstAdmin ? t("setup.firstAdmin.submit") : t("setup.member.submit")}
        </Button>
      </form>
    </SignedOutCard>
  );
}
