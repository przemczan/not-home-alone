import {
  assistantSettingsRoutes,
  assistantSignInRoutes,
  ownAssistantsRoutes,
  problemTypes,
  type AssistantModule,
  type AssistantSettings,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { appNavigation } from "./app-sign-in.ts";
import { auditLogQueryKey } from "./audit-log.ts";
import { ApiProblem, callRoute } from "./client.ts";
import { connectionsQueryKey } from "./connections.ts";

export const ownAssistantsQueryKey = ["own-assistants"] as const;
export const assistantSettingsQueryKey = ["assistant-settings"] as const;

/** How often a request that got no answer is checked again before the page says so. */
const SIGN_IN_RETRIES = 3;

/** What a member lets an assistant use. */
export interface AssistantReach {
  readonly modules: readonly AssistantModule[];
  /** Counts only with Calendar among the modules. */
  readonly outsideCalendars: boolean;
}

/** The app's request to connect, as the server checks it. */
export type AssistantSignInRequest = z.infer<
  typeof assistantSignInRoutes.readAssistantSignIn.request.query
>;

/** The app's PKCE challenge, which only allowing it takes. */
export type AssistantCodeChallenge = Pick<
  z.infer<typeof assistantSignInRoutes.allowAssistantSignIn.request.body>,
  "codeChallenge" | "codeChallengeMethod"
>;

/** The member's own assistants, and what it takes to connect another. */
export function useOwnAssistants() {
  return useQuery({
    queryKey: ownAssistantsQueryKey,
    queryFn: () => callRoute(ownAssistantsRoutes.listOwnAssistants),
  });
}

/** An admin sees members' assistants among the connections, and what became of them in the log. */
function useRefreshAssistants() {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [ownAssistantsQueryKey, connectionsQueryKey, auditLogQueryKey]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
}

/** Changes what one of the member's assistants may use, at once. */
export function useChangeOwnAssistant() {
  return useMutation({
    mutationFn: ({
      connectionId,
      reach,
    }: {
      readonly connectionId: string;
      readonly reach: AssistantReach;
    }) =>
      callRoute(ownAssistantsRoutes.changeOwnAssistant, {
        params: { connectionId },
        body: { modules: [...reach.modules], outsideCalendars: reach.outsideCalendars },
      }),
    onSettled: useRefreshAssistants(),
  });
}

/** Ends one of the member's assistants for good. */
export function useEndOwnAssistant() {
  return useMutation({
    mutationFn: (connectionId: string) =>
      callRoute(ownAssistantsRoutes.endOwnAssistant, { params: { connectionId } }),
    onSettled: useRefreshAssistants(),
  });
}

/** Whether members may connect an assistant, and the modules offered. Admins only. */
export function useAssistantSettings() {
  return useQuery({
    queryKey: assistantSettingsQueryKey,
    queryFn: () => callRoute(assistantSettingsRoutes.getAssistantSettings),
  });
}

/** Changes them; no longer allowing assistants ends every one. */
export function useChangeAssistantSettings() {
  const queryClient = useQueryClient();
  const refresh = useRefreshAssistants();
  return useMutation({
    mutationFn: (settings: AssistantSettings) =>
      callRoute(assistantSettingsRoutes.changeAssistantSettings, { body: settings }),
    onSuccess: (settings) => {
      queryClient.setQueryData(assistantSettingsQueryKey, settings);
    },
    onSettled: refresh,
  });
}

/** Checks the app's request on `/connect-assistant`; one that can't be trusted is refused. */
export function useAssistantSignIn(request: AssistantSignInRequest) {
  return useQuery({
    queryKey: ["assistant-sign-in", request],
    queryFn: () => callRoute(assistantSignInRoutes.readAssistantSignIn, { query: request }),
    // The same request stays refused.
    retry: (failureCount, error) =>
      !(
        error instanceof ApiProblem && error.problem.type === problemTypes.assistantSignInInvalid
      ) && failureCount < SIGN_IN_RETRIES,
  });
}

/** Lets the app act as the member, and hands it its one-time code by going back to it. */
export function useAllowAssistantSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      request,
      codeChallenge,
      reach,
    }: {
      readonly request: AssistantSignInRequest;
      readonly codeChallenge: AssistantCodeChallenge;
      readonly reach: AssistantReach;
    }) =>
      callRoute(assistantSignInRoutes.allowAssistantSignIn, {
        body: {
          ...request,
          ...codeChallenge,
          modules: [...reach.modules],
          outsideCalendars: reach.outsideCalendars,
        },
      }),
    onSuccess: ({ redirectTo }) => {
      appNavigation.assign(redirectTo);
    },
    // What is on offer may have changed since the page opened.
    onError: () => queryClient.invalidateQueries({ queryKey: ["assistant-sign-in"] }),
  });
}
