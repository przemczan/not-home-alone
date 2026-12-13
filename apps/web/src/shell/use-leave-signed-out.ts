import type { Session } from "@nothomealone/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { forgetMember } from "../api/session.ts";
import { forgetPushOnThisDevice } from "./push-device.ts";

/**
 * Leaves for the sign-in page once this device is signed out, then forgets everything the member
 * could see, and the browser drops this device's push subscription. Off the page first, so it
 * never shows to the signed-out caller.
 */
export function useLeaveSignedOut(): (signedOut: Session) => Promise<void> {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return async (signedOut) => {
    await navigate({ to: "/sign-in" });
    forgetMember(queryClient, signedOut);
    await forgetPushOnThisDevice();
  };
}
