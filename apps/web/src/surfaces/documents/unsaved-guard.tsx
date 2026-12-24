import { Button, Dialog } from "@nothomealone/design-system";
import { useBlocker } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export interface UnsavedGuard {
  /** True while a way out waits for the member's answer; hide the form meanwhile. */
  readonly asking: boolean;
  /** Asks to close the form: at once when nothing is unsaved. */
  readonly close: () => void;
  /** Goes on editing. */
  readonly stay: () => void;
  /** Takes the way out, discarding what isn't saved. */
  readonly discard: () => void;
  /** Lets every way out through from now; call it before leaving a form just saved. */
  readonly release: () => void;
}

/**
 * Holds every way out of a form while `unsaved` until the member answers: closing its dialog, a
 * link or Back; the browser asks itself before a reload or closing the tab.
 */
export function useUnsavedGuard(unsaved: boolean, onClose: () => void): UnsavedGuard {
  const [closing, setClosing] = useState(false);
  const released = useRef(false);
  // One function for every render, so the router keeps the one blocker rather than replacing it.
  const shouldBlock = useCallback(() => !released.current, []);
  const blocker = useBlocker({
    shouldBlockFn: shouldBlock,
    enableBeforeUnload: unsaved,
    disabled: !unsaved,
    withResolver: true,
  });
  const release = () => {
    released.current = true;
  };
  return {
    asking: closing || blocker.status === "blocked",
    close: () => {
      if (unsaved) setClosing(true);
      else onClose();
    },
    stay: () => {
      setClosing(false);
      blocker.reset?.();
    },
    discard: () => {
      release();
      if (blocker.status === "blocked") blocker.proceed();
      else onClose();
    },
    release,
  };
}

/** Asks before leaving what isn't saved, the focus on "Go on editing". */
export function UnsavedDialog({ guard }: { readonly guard: UnsavedGuard }) {
  const { t } = useTranslation("documents");
  const stay = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={guard.asking}
      tone="danger"
      title={t("leave.title")}
      description={t("leave.body")}
      closeLabel={t("form.close")}
      initialFocus={stay}
      onClose={guard.stay}
      actions={
        <>
          <Button ref={stay} variant="secondary" onClick={guard.stay}>
            {t("leave.stay")}
          </Button>
          <Button variant="danger" onClick={guard.discard}>
            {t("leave.discard")}
          </Button>
        </>
      }
    />
  );
}
