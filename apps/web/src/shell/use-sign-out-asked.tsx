import { Button, Dialog } from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useOutboxCount } from "../api/offline/outbox.ts";
import { useSignOut } from "../api/session.ts";
import { useLeaveSignedOut } from "./use-leave-signed-out.ts";

/** Signing this device out from a page. */
export interface SignOutAsked {
  /** Signs out, asking first when changes still wait to be sent. */
  readonly signOut: () => void;
  readonly isPending: boolean;
  /** The question, for the page to render. */
  readonly confirmation: ReactNode;
}

/**
 * Signs this device out. Signing out clears the shopping list's outbox, so with changes still
 * waiting, which would be lost, it asks first.
 *
 * @param next - the page to come back to once someone signs in; home when left out.
 */
export function useSignOutAsked(next?: string): SignOutAsked {
  const { t } = useTranslation();
  const signOut = useSignOut();
  const leave = useLeaveSignedOut();
  const unsentChanges = useOutboxCount();
  const [confirming, setConfirming] = useState(false);

  function signOutNow() {
    signOut.mutate(undefined, {
      onSuccess: (signedOut) => {
        setConfirming(false);
        void leave(signedOut, next);
      },
    });
  }
  function close() {
    setConfirming(false);
  }

  return {
    signOut: () => {
      if (unsentChanges > 0) setConfirming(true);
      else signOutNow();
    },
    isPending: signOut.isPending,
    confirmation: (
      <Dialog
        open={confirming}
        tone="danger"
        title={t("signOutConfirm.title")}
        description={t("signOutConfirm.unsentChangesWillBeLost", { count: unsentChanges })}
        closeLabel={t("signOutConfirm.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("signOutConfirm.cancel")}
            </Button>
            <Button variant="danger" loading={signOut.isPending} onClick={signOutNow}>
              {t("signOut")}
            </Button>
          </>
        }
      />
    ),
  };
}
