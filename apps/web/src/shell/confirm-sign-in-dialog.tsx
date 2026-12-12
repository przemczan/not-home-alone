import { problemTypes } from "@nothomealone/contracts";
import { Button, Dialog, PasswordInput } from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { setSignInConfirmer } from "../api/client.ts";
import { useConfirmSignIn } from "../api/session.ts";
import { commonErrorKey, problemTypeOf } from "./errors.ts";
import { usePasswordRevealLabels } from "./password-reveal-labels.ts";

type Answer = (confirmed: boolean) => void;

/**
 * Asks for the member's password when a request needs a recent sign-in. The API client waits for
 * the answer: confirmed, it sends the request once more; cancelled, the request fails as it was.
 * The Dialog stays mounted, so closing it returns focus to where the member was.
 */
export function ConfirmSignInDialog() {
  const { t } = useTranslation();
  const formId = useId();
  const passwordField = useRef<HTMLInputElement>(null);
  const revealLabels = usePasswordRevealLabels();
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  const [password, setPassword] = useState("");
  const confirm = useConfirmSignIn();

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
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password === "") return;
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

  return (
    <Dialog
      open={answer !== undefined}
      title={t("confirmSignIn.title")}
      description={t("confirmSignIn.body")}
      closeLabel={t("confirmSignIn.close")}
      initialFocus={passwordField}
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
          <Button type="submit" form={formId} loading={confirm.isPending}>
            {t("confirmSignIn.confirm")}
          </Button>
        </>
      }
    >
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
    </Dialog>
  );
}
