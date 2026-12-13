import {
  ssoRoutes,
  type AddSsoProvider,
  type ChangeSsoProvider,
  type SsoStarted,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditLogQueryKey } from "./audit-log.ts";
import { callRoute } from "./client.ts";
import { ownSignInMethodsQueryKey } from "./sign-in-methods.ts";

export const enabledSsoProvidersQueryKey = ["enabled-sso-providers"] as const;
export const ssoProviderSettingsQueryKey = ["sso-provider-settings"] as const;
const memberSsoLinksQueryKey = (memberId: string) => ["member-sso-links", memberId] as const;

/**
 * How the browser leaves for a provider's page: `location.assign`, a plain navigation, as the
 * page's CSP (`form-action 'self'`) blocks a form's redirect to another site. Tests stand in for
 * it, as jsdom's `location` can be neither left nor stubbed.
 */
export const providerNavigation = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

function goToProvider({ url }: SsoStarted): void {
  providerNavigation.assign(url);
}

/** The enabled providers, which the sign-in and join pages offer; anyone may ask. */
export function useEnabledSsoProviders() {
  return useQuery({
    queryKey: enabledSsoProvidersQueryKey,
    queryFn: () => callRoute(ssoRoutes.listEnabledSsoProviders),
  });
}

export interface SsoSignIn {
  readonly providerId: string;
  readonly sharedDevice: boolean;
  /** The page to come back to once signed in; home when left out. */
  readonly returnTo?: string | undefined;
}

/** Starts signing in with a provider, and goes there. */
export function useStartSsoSignIn() {
  return useMutation({
    mutationFn: ({ providerId, sharedDevice, returnTo }: SsoSignIn) =>
      callRoute(ssoRoutes.startSsoSignIn, {
        params: { providerId },
        body: { sharedDevice, ...(returnTo === undefined ? {} : { returnTo }) },
      }),
    onSuccess: goToProvider,
  });
}

export interface SsoJoin {
  readonly token: string;
  readonly providerId: string;
  readonly username: string;
  readonly displayName: string;
}

/** Starts joining by an invitation with a provider instead of a password, and goes there. */
export function useStartSsoJoin() {
  return useMutation({
    mutationFn: (join: SsoJoin) => callRoute(ssoRoutes.startSsoJoin, { body: join }),
    onSuccess: goToProvider,
  });
}

export interface SsoConfirm {
  readonly providerId: string;
  /** The page to come back to, confirmed. */
  readonly returnTo: string;
}

/** Starts confirming the member with one of their linked providers, and goes there. */
export function useStartSsoConfirm() {
  return useMutation({
    mutationFn: (confirm: SsoConfirm) => callRoute(ssoRoutes.startSsoConfirm, { body: confirm }),
    onSuccess: goToProvider,
  });
}

/** Starts linking a sign-in with a provider to the member, and goes there. Needs a recent sign-in. */
export function useStartOwnSsoLink() {
  return useMutation({
    mutationFn: (providerId: string) =>
      callRoute(ssoRoutes.startOwnSsoLink, { body: { providerId } }),
    onSuccess: goToProvider,
  });
}

/** Unlinks one of the member's own sign-ins; their last way of signing in is refused. */
export function useUnlinkOwnSso() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => callRoute(ssoRoutes.unlinkOwnSso, { params: { linkId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ownSignInMethodsQueryKey }),
  });
}

/** A managed member's linked sign-ins, for a Parent who manages them. */
export function useMemberSsoLinks(memberId: string) {
  return useQuery({
    queryKey: memberSsoLinksQueryKey(memberId),
    queryFn: () => callRoute(ssoRoutes.listMemberSsoLinks, { params: { memberId } }),
  });
}

/** Unlinks one of a managed member's sign-ins; their last way of signing in is refused. */
export function useUnlinkMemberSso(memberId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) =>
      callRoute(ssoRoutes.unlinkMemberSso, { params: { memberId, linkId } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: memberSsoLinksQueryKey(memberId) }),
  });
}

/** Every provider, never a client secret, and what the next one added takes. Admins only. */
export function useSsoProviderSettings() {
  return useQuery({
    queryKey: ssoProviderSettingsQueryKey,
    queryFn: () => callRoute(ssoRoutes.getSsoProviderSettings),
  });
}

/** Asks again for the providers, as the sign-in page offers them, and the audit log. */
function useRefreshProviders() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ssoProviderSettingsQueryKey }),
      queryClient.invalidateQueries({ queryKey: enabledSsoProvidersQueryKey }),
      queryClient.invalidateQueries({ queryKey: auditLogQueryKey }),
    ]);
}

/** Adds a provider with the id the settings answered. Admins only, with a recent sign-in. */
export function useAddSsoProvider() {
  const refresh = useRefreshProviders();
  return useMutation({
    mutationFn: (provider: AddSsoProvider) =>
      callRoute(ssoRoutes.addSsoProvider, { body: provider }),
    onSuccess: refresh,
  });
}

export interface SsoProviderChange {
  readonly providerId: string;
  readonly change: ChangeSsoProvider;
}

/** Changes a provider; its secret and issuer stay unless given. Admins only, with a recent sign-in. */
export function useChangeSsoProvider() {
  const refresh = useRefreshProviders();
  return useMutation({
    mutationFn: ({ providerId, change }: SsoProviderChange) =>
      callRoute(ssoRoutes.changeSsoProvider, { params: { providerId }, body: change }),
    onSuccess: refresh,
  });
}

/** Removes a provider no sign-in is linked to. Admins only, with a recent sign-in. */
export function useRemoveSsoProvider() {
  const refresh = useRefreshProviders();
  return useMutation({
    mutationFn: (providerId: string) =>
      callRoute(ssoRoutes.removeSsoProvider, { params: { providerId } }),
    onSettled: refresh,
  });
}
