import {
  accountsRoutes,
  passkeysRoutes,
  type PasskeyAssertion,
  type SecondFactorAnswer,
  type SecondFactorPending,
  type Session,
  type SignedInSession,
  type SignInResult,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";
import { instanceQueryKey } from "./instance.ts";
import { signWithPasskey } from "./passkey-ceremony.ts";

export const sessionQueryKey = ["session"] as const;

/** Whether the caller is signed in and as whom; kept up to date by the mutations below. */
export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: () => callRoute(accountsRoutes.getSession),
    staleTime: Infinity,
  });
}

/** Keeps the session a sign-in, a set-up or a password confirmation answered. */
export function rememberSession(queryClient: QueryClient, session: Session): void {
  queryClient.setQueryData<Session>(sessionQueryKey, session);
}

/** Removes every query a member could see: all but the instance's and the session's. */
export function forgetMemberQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) =>
      query.queryKey[0] !== instanceQueryKey[0] && query.queryKey[0] !== sessionQueryKey[0],
  });
}

/**
 * Forgets everything the signed-out member could see: every query but the instance's, and the
 * session becomes the signed-out one the server answered.
 */
export function forgetMember(queryClient: QueryClient, session: Session): void {
  forgetMemberQueries(queryClient);
  rememberSession(queryClient, session);
}

export interface Credentials {
  readonly username: string;
  readonly password: string;
  /** Whether the member said the device is shared, which ends the session sooner. */
  readonly sharedDevice: boolean;
}

/**
 * Keeps the sign-in waiting for its second factor in the signed-out session, as the server answers
 * it after a reload too; null when there is none (cancelled, or voided by too many wrong codes).
 */
export function rememberSecondFactorPending(
  queryClient: QueryClient,
  pending: SecondFactorPending | null,
): void {
  const session = queryClient.getQueryData<Session>(sessionQueryKey);
  if (session?.signedIn === true) return;
  rememberSession(queryClient, {
    signedIn: false,
    needsSetup: session?.needsSetup ?? false,
    secondFactorPending: pending,
  });
}

/**
 * Signs in with a password. A member with a second factor isn't signed in yet: the signed-out
 * session then holds the challenge, which `useVerifySecondFactor` finishes.
 */
export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credentials: Credentials) =>
      callRoute(accountsRoutes.signIn, { body: credentials }),
    onSuccess: (result: SignInResult) => {
      if (result.signedIn) rememberSession(queryClient, result);
      else {
        rememberSecondFactorPending(queryClient, {
          methods: result.methods,
          expiresAt: result.expiresAt,
        });
      }
    },
  });
}

export interface PasskeySignIn {
  /** Whether the member said the device is shared, which ends the session sooner. */
  readonly sharedDevice: boolean;
  /** The passkey the member already picked in the username field's autofill, if they did. */
  readonly response?: PasskeyAssertion | undefined;
}

/**
 * Signs in with a passkey alone, with no username and no second step: the browser asks for one of
 * the instance's passkeys, or sends the one picked in autofill. Answers null when the member
 * cancelled.
 */
export function useSignInWithPasskey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sharedDevice, response }: PasskeySignIn) => {
      const finish = (answer: PasskeyAssertion) =>
        callRoute(passkeysRoutes.signInWithPasskey, { body: { response: answer, sharedDevice } });
      return response === undefined
        ? signWithPasskey(() => callRoute(passkeysRoutes.startPasskeySignIn), finish)
        : finish(response);
    },
    onSuccess: (session: SignedInSession | null) => {
      if (session !== null) rememberSession(queryClient, session);
    },
  });
}

/**
 * Offers the instance's passkeys in the username field's autofill, which needs an
 * `autocomplete="username webauthn"` field on the page: answers the passkey the member picks, or
 * null when the offer is cancelled, as when the page goes or another ceremony starts.
 */
export function passkeyFromAutofill(): Promise<PasskeyAssertion | null> {
  return signWithPasskey(
    () => callRoute(passkeysRoutes.startPasskeySignIn),
    (response) => Promise.resolve(response),
    { autofill: true },
  );
}

/**
 * Finishes a sign-in waiting for its second step with one of the member's passkeys. Answers null
 * when the member cancelled.
 */
export function usePasskeySecondFactor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      signWithPasskey(
        () => callRoute(passkeysRoutes.startPasskeySecondFactor),
        (response) =>
          callRoute(accountsRoutes.verifySecondFactor, { body: { method: "passkey", response } }),
      ),
    onSuccess: (session: SignedInSession | null) => {
      if (session !== null) rememberSession(queryClient, session);
    },
  });
}

/** Finishes a sign-in waiting for its second factor, with an app's code or a recovery code. */
export function useVerifySecondFactor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answer: SecondFactorAnswer) =>
      callRoute(accountsRoutes.verifySecondFactor, { body: answer }),
    onSuccess: (session: SignedInSession) => {
      rememberSession(queryClient, session);
    },
  });
}

/** Signs out; the caller then leaves the page and calls `forgetMember` with the answer. */
export function useSignOut() {
  return useMutation({ mutationFn: () => callRoute(accountsRoutes.signOut) });
}

/** Confirms the member's password, which counts as a recent sign-in for a while. */
export function useConfirmSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) =>
      callRoute(accountsRoutes.confirmSignIn, { body: { password } }),
    onSuccess: (session: SignedInSession) => {
      rememberSession(queryClient, session);
    },
  });
}

/**
 * Confirms the member's sign-in with one of their passkeys, which counts as a recent sign-in for a
 * while. Answers null when the member cancelled.
 */
export function useConfirmSignInWithPasskey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      signWithPasskey(
        () => callRoute(passkeysRoutes.startPasskeyConfirm),
        (response) => callRoute(passkeysRoutes.confirmSignInWithPasskey, { body: { response } }),
      ),
    onSuccess: (session: SignedInSession | null) => {
      if (session !== null) rememberSession(queryClient, session);
    },
  });
}
