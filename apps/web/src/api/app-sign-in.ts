import { appSignInRoutes, type IssueAppSignInCode } from "@nothomealone/contracts";
import { useMutation } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/**
 * How the browser leaves for the native app's link: `location.assign`, a plain navigation. Tests
 * stand in for it, as jsdom's `location` can be neither left nor stubbed.
 */
export const appNavigation = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

/**
 * Issues a one-time code for the native app, once the signed-in member confirmed on
 * `/app-sign-in`, and hands it to the app by going to the link the server answered. A link the
 * server doesn't allow is refused with `app-sign-in-redirect-invalid`, and nothing is issued.
 */
export function useIssueAppSignInCode() {
  return useMutation({
    mutationFn: (request: IssueAppSignInCode) =>
      callRoute(appSignInRoutes.issueAppSignInCode, { body: request }),
    onSuccess: ({ redirectTo }) => {
      appNavigation.assign(redirectTo);
    },
  });
}
