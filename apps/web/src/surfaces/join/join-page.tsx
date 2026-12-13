import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type Role,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAcceptInvitation, useInvitation } from "../../api/invitations.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";

/**
 * Joining the family by an invitation (`/join#<token>`): the invitee picks a username, a display
 * name and a password, and is signed in with the invitation's role.
 */
export function JoinPage() {
  const { t } = useTranslation("accounts");
  const token = useTokenFromAddress();
  if (token === undefined) {
    return <SignedOutCard title={t("join.noLink.title")} description={t("join.noLink.body")} />;
  }
  // Keyed by the token, so another link starts afresh.
  return <JoinWithInvitation key={token} token={token} />;
}

function JoinWithInvitation({ token }: { readonly token: string }) {
  const { t } = useTranslation("accounts");
  const invitation = useInvitation(token);
  const [usedUp, setUsedUp] = useState(false);

  if (usedUp || problemTypeOf(invitation.error) === problemTypes.invitationInvalid) {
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
        <p className="m-0 type-body text-fg-2">{t("join.checking")}</p>
      </SignedOutCard>
    );
  }
  return (
    <JoinForm
      token={token}
      role={invitation.data.role}
      familyName={invitation.data.familyName ?? undefined}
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
  readonly onUsedUp: () => void;
}

function JoinForm({ token, role, familyName, onUsedUp }: JoinFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const accept = useAcceptInvitation();
  const revealLabels = usePasswordRevealLabels();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!usernameValid || !displayNameValid || lengthRejection !== undefined) return;
    accept.mutate(
      { token, username: username.trim(), displayName: displayName.trim(), password },
      {
        onSuccess: () => {
          void navigate({ to: "/", replace: true });
        },
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.invitationInvalid) onUsedUp();
        },
      },
    );
  }

  const error = accept.error;
  const errorType = problemTypeOf(error);
  const rejections = passwordRejectionsOf(error);
  const usernameError =
    checked && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken
        ? t("usernameTaken")
        : undefined;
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
      title={t("join.title")}
      description={t("join.intro", { role: t(`roles.${role}`) })}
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
        <Button type="submit" variant="accent" size="lg" fullWidth loading={accept.isPending}>
          {t("join.submit")}
        </Button>
      </form>
    </SignedOutCard>
  );
}
