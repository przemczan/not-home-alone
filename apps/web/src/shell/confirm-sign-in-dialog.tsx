import { problemTypes } from "@nothomealone/contracts";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { setSignInConfirmer } from "../api/client.ts";
import { useConfirmSignIn } from "../api/session.ts";
import { commonErrorKey, problemTypeOf } from "./errors.ts";
import { TextField } from "./text-field.tsx";

type Answer = (confirmed: boolean) => void;

/**
 * Asks for the member's password when a request needs a recent sign-in. The API client waits for
 * the answer: confirmed, it sends the request once more; cancelled, the request fails as it was.
 */
export function ConfirmSignInDialog() {
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);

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

  return answer === undefined ? null : <PasswordDialog onAnswer={answer} />;
}

function PasswordDialog({ onAnswer }: { readonly onAnswer: Answer }) {
  const { t } = useTranslation();
  const titleId = useId();
  const bodyId = useId();
  const [password, setPassword] = useState("");
  const confirm = useConfirmSignIn();
  const returnFocusTo = useRef<Element | null>(document.activeElement);

  useEffect(() => {
    const focused = returnFocusTo.current;
    return () => {
      if (focused instanceof HTMLElement) focused.focus();
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password === "") return;
    confirm.mutate(password, {
      onSuccess: () => {
        onAnswer(true);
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
    <div className="fixed inset-0 z-modal grid place-items-center bg-surface-inverse/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="w-full max-w-112 rounded-dialog bg-surface-raised p-card text-fg-1 shadow-floating"
        onKeyDown={(event) => {
          if (event.key === "Escape") onAnswer(false);
        }}
      >
        <h2 id={titleId}>{t("confirmSignIn.title")}</h2>
        <p id={bodyId}>{t("confirmSignIn.body")}</p>
        <form onSubmit={submit} noValidate>
          <TextField
            label={t("confirmSignIn.password")}
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={setPassword}
            error={error}
          />
          <div className="flex gap-3">
            <button type="submit" disabled={confirm.isPending}>
              {t("confirmSignIn.confirm")}
            </button>
            <button
              type="button"
              onClick={() => {
                onAnswer(false);
              }}
            >
              {t("confirmSignIn.cancel")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
