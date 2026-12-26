// Accounts is part of the core: always on, never one of the switchable modules.
export {
  createAccountsModule,
  type AccountsModule,
  type AccountsModuleDependencies,
} from "./accounts.module.ts";
export {
  ASSISTANT_SCOPE,
  protectedResourceMetadataAddress,
} from "./adapters/oauth/oauth-routes.ts";
export { SharpAvatarProcessor } from "./adapters/images/sharp-avatar-processor.ts";
export { JoseGoogleIdTokenVerifier } from "./adapters/sso/jose-google-id-token-verifier.ts";
export { SsoProtocolByKind } from "./adapters/sso/sso-protocol-by-kind.ts";
export type { IssuedSetupLink } from "./application/issue-first-admin-setup-link.ts";
export type { ListMembers } from "./application/list-members.ts";
export { AdminAlreadyExists, NotAnAdmin } from "./domain/errors.ts";
export type { Member, Role } from "./domain/member.ts";
export type { SsoProviderKind } from "./domain/sso.ts";
export { memberTimeZone } from "./domain/time-zone.ts";
export type { AdminResetAlert, AdminResetAlertRequest } from "./ports/admin-reset-alert.ts";
export type { AssistantConnectedNotice } from "./ports/assistant-connected-notice.ts";
export type { AvatarProcessor } from "./ports/avatar-processor.ts";
export type { FamilyProfile } from "./ports/family-profile.ts";
export type { GoogleIdTokenVerifier } from "./ports/google-id-token-verifier.ts";
export type { MemberDataRemover } from "./ports/member-data-remover.ts";
export type { MemberProfilesChanged } from "./ports/member-profiles-changed.ts";
export type { MemberTimeZonesChanged } from "./ports/member-time-zones-changed.ts";
export { memberIdsOfFamily, memberOwnTimeZone } from "./adapters/sqlite/member-time-zones.ts";
export type { ModulePermissionsPort } from "./ports/module-permissions.ts";
export {
  PasskeySignCountWentBackError,
  PasskeyVerificationFailedError,
  type PasskeyAssertion,
  type PasskeyDescriptor,
  type PasskeyOptions,
  type PasskeyRegistration,
  type PasskeyUser,
  type PasskeyVerifier,
  type StoredPasskey,
  type VerifiedAssertion,
  type VerifiedPasskey,
} from "./ports/passkey-verifier.ts";
export type { PasswordHasher } from "./ports/password-hasher.ts";
export {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoAuthorizationRequest,
  type SsoCallback,
  type SsoEndpoint,
  type SsoIdentity,
  type SsoProtocol,
} from "./ports/sso-protocol.ts";
