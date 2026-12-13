import type { SsoCallbackError } from "@nothomealone/contracts";
import { useToast } from "@nothomealone/design-system";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { signInMethodsPath } from "./admin-gate.tsx";
import { useSsoCallbackError } from "./sso-callback-error.ts";

/** The pages that say themselves why a round trip to a provider failed. */
const pagesWithOwnErrors: readonly string[] = [signInMethodsPath];

const confirmErrors = ["not-linked", "sso-failed"] as const satisfies readonly SsoCallbackError[];
const notLinkedOnly = ["not-linked"] as const satisfies readonly SsoCallbackError[];

/**
 * Says, as a toast on whatever page asked for it, why confirming the member with a provider failed
 * (the confirm-sign-in dialog's SSO buttons): the callback comes back to that page with `?error=`.
 */
export function SsoConfirmErrorToast() {
  const { t } = useTranslation();
  const toast = useToast();
  const pathname = useLocation({ select: (location) => location.pathname });
  const error = useSsoCallbackError(
    pagesWithOwnErrors.includes(pathname) ? notLinkedOnly : confirmErrors,
  );

  // Once, as the page opens with it, whatever renders after.
  const shown = useRef<SsoCallbackError | undefined>(undefined);
  useEffect(() => {
    if (error === undefined || shown.current === error) return;
    shown.current = error;
    toast.show({ tone: "danger", title: t(`confirmSignIn.sso.${error}`) });
  }, [error, toast, t]);

  return null;
}
