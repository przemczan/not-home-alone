import type { AndroidApp } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { Clock } from "../../platform/clock.ts";
import type { NamedConnection, ThroughConnection } from "../../platform/modules/index.ts";
import type { Database } from "../../platform/database/open.ts";
import type { Email } from "../../platform/email/index.ts";
import type { FastifyInstance } from "fastify";
import type { CountRequest } from "../../platform/http/api-rate-limit.ts";
import type { AssistantResolver, CallerResolver } from "../../platform/http/caller.ts";
import type { RouteHandlers } from "../../platform/http/routes.ts";
import type { OutgoingFetch } from "../../platform/outgoing-requests/outgoing-fetch.ts";
import type { SecuritySettings } from "../../platform/security/security-settings.ts";
import type { FileStorage } from "../../platform/storage/file-storage.ts";
import { Argon2PasswordHasher } from "./adapters/crypto/argon2-password-hasher.ts";
import { RandomTokenGenerator } from "./adapters/crypto/random-token-generator.ts";
import {
  SecretKeyRecoveryCodeHasher,
  SecretKeySealer,
} from "./adapters/crypto/secret-key-crypto.ts";
import { SvgQrCodeRenderer } from "./adapters/crypto/svg-qr-code-renderer.ts";
import { PlatformConfirmationMailer } from "./adapters/email/platform-confirmation-mailer.ts";
import { PlatformInvitationMailer } from "./adapters/email/platform-invitation-mailer.ts";
import {
  createAccountsHandlers,
  sessionCallerResolver,
} from "./adapters/http/accounts-handlers.ts";
import { FetchedClientMetadataSource } from "./adapters/oauth/fetched-client-metadata-source.ts";
import { registerOAuthRoutes } from "./adapters/oauth/oauth-routes.ts";
import {
  SqliteAssistantClientRepository,
  SqliteAssistantCodeRepository,
  SqliteAssistantSettingsRepository,
  SqliteAssistantTokenRepository,
} from "./adapters/sqlite/sqlite-assistant-repositories.ts";
import { SqliteAppSignInCodeRepository } from "./adapters/sqlite/sqlite-app-sign-in-code-repository.ts";
import { SqliteEmailConfirmationRepository } from "./adapters/sqlite/sqlite-email-confirmation-repository.ts";
import { SqliteInvitationRepository } from "./adapters/sqlite/sqlite-invitation-repository.ts";
import { SqliteMemberRepository } from "./adapters/sqlite/sqlite-member-repository.ts";
import { SqliteRecoveryCodeRepository } from "./adapters/sqlite/sqlite-recovery-code-repository.ts";
import { SqliteSecondFactorRepository } from "./adapters/sqlite/sqlite-second-factor-repository.ts";
import { SqliteConnectionRepository } from "./adapters/sqlite/sqlite-connection-repository.ts";
import { SqliteSessionRepository } from "./adapters/sqlite/sqlite-session-repository.ts";
import { SqliteSetupLinkRepository } from "./adapters/sqlite/sqlite-setup-link-repository.ts";
import { SqliteSignInChallengeRepository } from "./adapters/sqlite/sqlite-sign-in-challenge-repository.ts";
import { SqliteGoogleSignInNonceRepository } from "./adapters/sqlite/sqlite-google-sign-in-nonce-repository.ts";
import { SqliteSsoFlowRepository } from "./adapters/sqlite/sqlite-sso-flow-repository.ts";
import { SqliteSsoLinkRepository } from "./adapters/sqlite/sqlite-sso-link-repository.ts";
import { SqliteSsoProviderRepository } from "./adapters/sqlite/sqlite-sso-provider-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { SqliteWebauthnChallengeRepository } from "./adapters/sqlite/sqlite-webauthn-challenge-repository.ts";
import { StorageAvatarFiles } from "./adapters/storage/storage-avatar-files.ts";
import { SimpleWebauthnPasskeys } from "./adapters/webauthn/simplewebauthn-passkeys.ts";
import { AcceptInvitation, InvitationJoining } from "./application/accept-invitation.ts";
import { AddMember } from "./application/add-member.ts";
import { AdminEnrolments } from "./application/admin-enrolments.ts";
import { ExchangeAppSignInCode, IssueAppSignInCode } from "./application/app-sign-in.ts";
import {
  IssueGoogleSignInNonce,
  RemoveEndedGoogleSignInNonces,
  SignInWithGoogleAccount,
} from "./application/google-account-sign-in.ts";
import { AssistantEnder } from "./application/assistant-ender.ts";
import { AssistantOffers } from "./application/assistant-offers.ts";
import {
  AssistantSignIn,
  mcpAddress,
  RegisterAssistantClient,
} from "./application/assistant-sign-in.ts";
import {
  AssistantTokens,
  RemoveEndedAssistants,
  ResolveAssistant,
  type AssistantTokensDependencies,
} from "./application/assistant-tokens.ts";
import { ManageAssistantSettings, OwnAssistants } from "./application/assistants.ts";
import { RemoveAvatar, SetAvatar } from "./application/avatars.ts";
import { ChangeEmail } from "./application/change-email.ts";
import { CompleteSetup } from "./application/complete-setup.ts";
import { ConfirmEmail } from "./application/confirm-email.ts";
import { ConfirmSignIn } from "./application/confirm-sign-in.ts";
import { CreateInvitation } from "./application/create-invitation.ts";
import { EndAllSessions } from "./application/end-all-sessions.ts";
import { EndMemberSessions } from "./application/end-member-sessions.ts";
import { EndSession } from "./application/end-session.ts";
import {
  EmailConfirmations,
  RemoveEndedEmailConfirmations,
} from "./application/email-confirmations.ts";
import { InspectInvitation } from "./application/inspect-invitation.ts";
import { InspectSetupLink } from "./application/inspect-setup-link.ts";
import { InvitationEmailing } from "./application/invitation-emailing.ts";
import { IssueFirstAdminSetupLink } from "./application/issue-first-admin-setup-link.ts";
import { IssueMemberSetupLink } from "./application/issue-member-setup-link.ts";
import { ListInvitations } from "./application/list-invitations.ts";
import { ListMembers } from "./application/list-members.ts";
import {
  ManageConnections,
  ReadThisConnection,
  ResolveConnection,
} from "./application/connections.ts";
import { ListSessions } from "./application/list-sessions.ts";
import { ReadProfile } from "./application/read-profile.ts";
import { GetMemberPermissions, SetMemberPermissions } from "./application/member-permissions.ts";
import { MemberSetupLinks } from "./application/member-setup-links.ts";
import { ChangePassword, RemovePassword } from "./application/own-password.ts";
import {
  AddTotp,
  ListSignInMethods,
  RegenerateRecoveryCodes,
  RemoveSecondFactor,
  StartTotpEnrolment,
} from "./application/own-second-factors.ts";
import { PasskeyCeremonies } from "./application/passkey-ceremonies.ts";
import {
  AddPasskey,
  ConfirmSignInWithPasskey,
  RenamePasskey,
  SignInWithPasskey,
  StartJoinPasskey,
  StartPasskeyConfirm,
  StartPasskeyRegistration,
  StartPasskeySecondFactor,
  StartPasskeySignIn,
  StartSetupPasskey,
} from "./application/passkeys.ts";
import { RemoveEndedSessions } from "./application/remove-ended-sessions.ts";
import { LeaveFamily, MemberRemover, RemoveMember } from "./application/remove-member.ts";
import { ReplaceOneTimePassword } from "./application/replace-one-time-password.ts";
import { ResetAdmin } from "./application/reset-admin.ts";
import { ResolveSession } from "./application/resolve-session.ts";
import { RevokeInvitation } from "./application/revoke-invitation.ts";
import { SecondFactorKeeper } from "./application/second-factor-keeper.ts";
import { SignInChallenges, VerifySecondFactor } from "./application/second-factor-sign-in.ts";
import { SendEmailConfirmation } from "./application/send-email-confirmation.ts";
import { SendInvitationEmail } from "./application/send-invitation-email.ts";
import { SessionStarter } from "./application/session-starter.ts";
import { SessionStatus } from "./application/session-status.ts";
import { SetAdmin } from "./application/set-admin.ts";
import { SetMemberDisabled } from "./application/set-member-disabled.ts";
import { SetOneTimePassword } from "./application/set-one-time-password.ts";
import {
  CheckSetupSecondFactor,
  StartSetupSecondFactor,
} from "./application/setup-second-factor.ts";
import { SignIn } from "./application/sign-in.ts";
import { SignInAttempts } from "./application/sign-in-attempts.ts";
import { SignInMethodCounter } from "./application/sign-in-method-count.ts";
import { SignInThrottle } from "./application/sign-in-throttle.ts";
import {
  CompleteSsoFlow,
  ReceiveSsoFormPost,
  RemoveEndedSsoFlows,
  StartSsoFlow,
  type SsoFlowDependencies,
} from "./application/sso-flows.ts";
import { ListMemberSsoLinks, UnlinkSso } from "./application/sso-links.ts";
import {
  ListEnabledSsoProviders,
  SsoProviders,
  SsoProviderSettingsService,
} from "./application/sso-providers.ts";
import { SignOut } from "./application/sign-out.ts";
import { TotpEnrolments } from "./application/totp-enrolment.ts";
import { UpdateProfile } from "./application/update-profile.ts";
import { UseLinkedEmail } from "./application/use-linked-email.ts";
import { hasEnded, sessionLifetimesFromMinutes, type SessionLifetimes } from "./domain/session.ts";
import type { AssistantConnectedNotice } from "./ports/assistant-connected-notice.ts";
import type { ConnectionPlacesNotice } from "./ports/connection-places-notice.ts";
import type { AssistantModuleAccess } from "./ports/assistant-module-access.ts";
import type { AuditRecorder } from "./ports/audit-recorder.ts";
import type { AvatarProcessor } from "./ports/avatar-processor.ts";
import type { ClientMetadataSource } from "./ports/client-metadata-source.ts";
import type { ConfirmationMailer } from "./ports/confirmation-mailer.ts";
import type { FamilyProfile } from "./ports/family-profile.ts";
import type { GoogleIdTokenVerifier } from "./ports/google-id-token-verifier.ts";
import type { InvitationMailer } from "./ports/invitation-mailer.ts";
import type { MemberDataRemover } from "./ports/member-data-remover.ts";
import type { MemberProfilesChanged } from "./ports/member-profiles-changed.ts";
import type { MembersChangedPublisher } from "./ports/members-changed-publisher.ts";
import type { MemberTimeZonesChanged } from "./ports/member-time-zones-changed.ts";
import type { ModulePermissionsPort } from "./ports/module-permissions.ts";
import type { PasskeyVerifier } from "./ports/passkey-verifier.ts";
import type { PasswordHasher } from "./ports/password-hasher.ts";
import type { AdminResetAlert } from "./ports/admin-reset-alert.ts";
import type { SessionEndedNotifier } from "./ports/session-ended-notifier.ts";
import {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoProtocol,
} from "./ports/sso-protocol.ts";

export interface AccountsModuleDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** The running release's version, which an integration session's connection test answers. */
  readonly release: string;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  readonly sessionEnded: SessionEndedNotifier;
  /**
   * Tells every member's open screens the family's member list changed, once a change committed;
   * one that does nothing in a server command, which has no screens to tell.
   */
  readonly membersChanged: MembersChangedPublisher;
  /** The platform's audit log, which accounts' security events go to. */
  readonly audit: AuditRecorder;
  /**
   * An admin's settings: the per-address limits on failed sign-ins, read on each attempt, and how
   * long sessions last, read each time a session is checked.
   */
  readonly securitySettings: Pick<SecuritySettings, "current" | "sessionLifetimes">;
  /** argon2id by default; tests may pass a faster one. */
  readonly passwordHasher?: PasswordHasher;
  /** The platform's storage port, which avatars are read from and stored in. */
  readonly files: FileStorage;
  /**
   * A `SharpAvatarProcessor` on the server's one media slot; tests may pass one that pretends a
   * photo is larger.
   */
  readonly avatarProcessor: AvatarProcessor;
  /** The family's name and time zone, which the platform keeps. */
  readonly familyProfile: FamilyProfile;
  /** Members' permissions on modules, which the platform keeps; accounts decides who sets them. */
  readonly modulePermissions: ModulePermissionsPort;
  /** Removes a removed member's data the platform and the modules keep, in the removal's transaction. */
  readonly memberData: MemberDataRemover;
  /** Tells the modules a member's own time zone changed, in the change's transaction. */
  readonly memberTimeZones: MemberTimeZonesChanged;
  /**
   * Tells the modules a member joined the family or their profile birthday changed, in the
   * change's transaction.
   */
  readonly memberProfiles: MemberProfilesChanged;
  /** Alerts the other admins when an admin is reset, through the platform's notifications. */
  readonly adminResetAlert: AdminResetAlert;
  /**
   * The instance's secret key (docs/installation/decisions/0008-secret-key-in-archives.md), which
   * seals second factors' secrets and keys recovery codes' HMACs.
   */
  readonly secretKey: Uint8Array;
  /**
   * OpenID Connect and GitHub's OAuth 2, for SSO sign-ins; the server passes openid-client's, tests
   * a fake. Left out, as by the server commands, which sign no one in, every provider is out of reach.
   */
  readonly ssoProtocol?: SsoProtocol;
  /** Whether an SSO provider's issuer may be a loopback `http://` URL: outside production only. */
  readonly allowLoopbackSsoIssuer?: boolean;
  /**
   * Whether an admin needs a second factor, at set-up and before acting as one
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md); false in demo mode
   * (docs/accounts-and-access/decisions/0028-demo-mode.md). True when left out.
   */
  readonly adminsNeedSecondFactor?: boolean;
  /**
   * WebAuthn for passkeys; @simplewebauthn/server's for the instance's origin by default, tests a
   * fake, as no test has an authenticator.
   */
  readonly passkeyVerifier?: PasskeyVerifier;
  /**
   * The app's Android builds whose passkey answers the default verifier accepts besides the
   * instance's origin: the contracts' `trustedAndroidApps` on the server. Left out, as by the server
   * commands, which sign no one in, only the instance's origin is accepted.
   */
  readonly trustedAndroidApps?: readonly AndroidApp[];
  /**
   * The app links the native app's one-time sign-in codes may be sent to, matched exactly: the
   * contracts' `appSignInRedirectUris` on the server, a test link in tests.
   */
  readonly allowedAppRedirectUris: readonly string[];
  /**
   * Checks a phone Google account's ID token: jose's on Google's published keys in the server, a
   * fake in tests. Left out, as by the server commands, which sign no one in, every token fails.
   */
  readonly googleIdTokenVerifier?: GoogleIdTokenVerifier;
  /**
   * The publisher's Google Web client, the one audience a phone Google account's ID token is
   * accepted for: the contracts' `publisherGoogleServerClientId` on the server, a test client in
   * tests. Empty, or left out, turns phone Google account sign-in off.
   */
  readonly googleServerClientId?: string;
  /**
   * The platform's email, which invitations are sent with, and the instance's language, which an
   * invitation without one is written in. Left out, as by the server commands, which invite no
   * one, email is off.
   */
  readonly email?: { readonly platform: Email; readonly defaultLanguage: Language };
  /**
   * What connecting an assistant needs of the platform. Left out, as by the server commands, which
   * connect none, no module is on offer; ending assistants works all the same.
   */
  readonly assistants?: {
    readonly access: AssistantModuleAccess;
    /** Reads the metadata document of an app, at an address the app chose. */
    readonly outgoingFetch: OutgoingFetch;
    readonly connected: AssistantConnectedNotice;
  };
  /**
   * Told of a connection that gained "Know which places members are at". Left out, as by the server commands, which
   * change no connection's reach, no one is told.
   */
  readonly connectionPlaces?: ConnectionPlacesNotice;
}

/** The protocol of a composition that signs no one in with SSO. */
const unavailableSsoProtocol: SsoProtocol = {
  usesIdToken: () => false,
  discover: () => Promise.reject(new SsoDiscoveryFailedError("SSO isn't available here")),
  authorizationUrl: () => Promise.reject(new SsoDiscoveryFailedError("SSO isn't available here")),
  exchange: () => Promise.reject(new SsoExchangeFailedError("SSO isn't available here")),
};

/** The modules of a composition that connects no assistants. */
const noModuleAccess: AssistantModuleAccess = {
  isOn: () => false,
  permissionFor: () => "none",
};

/** The metadata documents of a composition that connects no assistants. */
const unavailableClientMetadata: ClientMetadataSource = {
  read: () => Promise.resolve(undefined),
};

/** The notice of a composition that connects no assistants. */
const noConnectedNotice: AssistantConnectedNotice = { assistantConnected: () => undefined };

/** The notice of a composition that changes no connection's reach. */
const noConnectionPlacesNotice: ConnectionPlacesNotice = { connectionMayKnow: () => undefined };

/** The mailer of a composition that sends no email. */
const unsetInvitationMailer: InvitationMailer = {
  isSet: () => false,
  send: () => Promise.resolve({ status: "not-set" }),
};

/** The confirmation mailer of a composition that sends no email. */
const unsetConfirmationMailer: ConfirmationMailer = {
  isSet: () => false,
  sendConfirmationLink: () => Promise.resolve({ status: "not-set" }),
};

/** The verifier of a composition that signs no one in with a phone Google account. */
const unavailableGoogleIdTokenVerifier: GoogleIdTokenVerifier = {
  verify: () => Promise.reject(new SsoExchangeFailedError("Google sign-in isn't available here")),
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Accounts as the rest of the server uses it. */
export interface AccountsModule {
  readonly handlers: RouteHandlers;
  readonly callers: CallerResolver;
  /** The assistants the MCP server lets in. */
  readonly assistants: AssistantResolver;
  /** Adds the routes assistants sign in through, which are outside the API and its route table. */
  registerOAuthRoutes(app: FastifyInstance, countRequest: CountRequest): Promise<void>;
  /**
   * Sweeps assistants' codes and tokens that ended, assistants left unused and apps no one
   * connected; the server runs it every hour.
   */
  readonly removeEndedAssistants: RemoveEndedAssistants;
  readonly issueFirstAdminSetupLink: IssueFirstAdminSetupLink;
  /** The server's `reset-admin` command. */
  readonly resetAdmin: ResetAdmin;
  readonly listMembers: ListMembers;
  /** Sweeps the sessions that ended; the server runs it every hour. */
  readonly removeEndedSessions: RemoveEndedSessions;
  /** Every session's id, which the platform's sweeps of what a session holds check against. */
  sessionIds(familyId: string): readonly string[];
  /** The connections of these ids, ended ones too, to name on what was made through them. */
  connectionsById(
    familyId: string,
    connectionIds: readonly string[],
  ): ReadonlyMap<string, ThroughConnection>;
  /** The connections with the ability "Know which places members are at" now. */
  connectionsThatMayKnowWhoIsHome(familyId: string): readonly NamedConnection[];
  /** The ids of the member's app sessions that haven't ended; none is ever on a shared device. */
  ownAppSessionIds(familyId: string, memberId: string): readonly string[];
  /** Sweeps the sign-ins that waited for a second factor too long; the server runs it every hour. */
  readonly signInChallenges: SignInChallenges;
  /** Sweeps the SSO flows used or expired; the server runs it every hour. */
  readonly removeEndedSsoFlows: RemoveEndedSsoFlows;
  /** Sweeps the email confirmation links used or expired; the server runs it every hour. */
  readonly removeEndedEmailConfirmations: RemoveEndedEmailConfirmations;
  /**
   * The member's confirmed email, the one other modules may send to; null without one, or for a
   * member who isn't in the family (docs/accounts-and-access/decisions/0027-confirmed-email.md).
   */
  confirmedEmailOf(familyId: string, memberId: string): string | null;
  /** Sweeps the phone Google account sign-ins' nonces used or expired; the server runs it every hour. */
  readonly removeEndedGoogleSignInNonces: RemoveEndedGoogleSignInNonces;
  /** Sweeps the passkey ceremonies' challenges used or expired; the server runs it every hour. */
  readonly passkeyCeremonies: PasskeyCeremonies;
}

/** The composition root of accounts: members, sessions and set-up links. */
export function createAccountsModule(dependencies: AccountsModuleDependencies): AccountsModule {
  const { database, clock, origin, audit, securitySettings, familyProfile } = dependencies;
  const lifetimes = (): SessionLifetimes =>
    sessionLifetimesFromMinutes(securitySettings.sessionLifetimes());
  const members = new SqliteMemberRepository(database.db);
  const sessions = new SqliteSessionRepository(database.db);
  const connections = new SqliteConnectionRepository(database.db);
  const links = new SqliteSetupLinkRepository(database.db);
  const invitations = new SqliteInvitationRepository(database.db);
  const transactions = new SqliteTransactionRunner(database.sqlite);
  const invitationEmailing = new InvitationEmailing({
    invitations,
    members,
    mailer:
      dependencies.email === undefined
        ? unsetInvitationMailer
        : new PlatformInvitationMailer({
            email: dependencies.email.platform,
            family: familyProfile,
            defaultLanguage: dependencies.email.defaultLanguage,
          }),
    transactions,
    clock,
    audit,
  });
  const hasher = dependencies.passwordHasher ?? new Argon2PasswordHasher();
  const tokens = new RandomTokenGenerator();
  const emailConfirmationRepository = new SqliteEmailConfirmationRepository(database.db);
  const emailConfirmations = new EmailConfirmations({
    confirmations: emailConfirmationRepository,
    mailer:
      dependencies.email === undefined
        ? unsetConfirmationMailer
        : new PlatformConfirmationMailer({
            email: dependencies.email.platform,
            family: familyProfile,
            defaultLanguage: dependencies.email.defaultLanguage,
          }),
    tokens,
    transactions,
    clock,
    audit,
  });
  const notifier = dependencies.sessionEnded;
  const assistantCodes = new SqliteAssistantCodeRepository(database.db);
  const assistants = new AssistantEnder({ connections, codes: assistantCodes, clock, audit });
  const assistantClients = new SqliteAssistantClientRepository(database.db);
  const assistantSettings = new SqliteAssistantSettingsRepository(database.db);
  const assistantOffers = new AssistantOffers({
    settings: assistantSettings,
    access: dependencies.assistants?.access ?? noModuleAccess,
  });
  const assistantTokensDependencies: AssistantTokensDependencies = {
    clients: assistantClients,
    codes: assistantCodes,
    assistantTokens: new SqliteAssistantTokenRepository(database.db),
    settings: assistantSettings,
    connections,
    members,
    ender: assistants,
    tokens,
    transactions,
    clock,
    audit,
    notice: dependencies.assistants?.connected ?? noConnectedNotice,
    origin,
  };
  const resolveAssistant = new ResolveAssistant({
    ...assistantTokensDependencies,
    offers: assistantOffers,
  });
  const { membersChanged } = dependencies;
  // Its deletions run on the connection accounts' transactions run on, so they are part of them.
  const avatarFiles = new StorageAvatarFiles(dependencies.files, database.db);
  const factors = new SqliteSecondFactorRepository(database.db);
  const codes = new SqliteRecoveryCodeRepository(database.db);
  const adminEnrolments = new AdminEnrolments({
    factors,
    codes,
    required: dependencies.adminsNeedSecondFactor ?? true,
  });
  const challengeRepository = new SqliteSignInChallengeRepository(database.db);
  const webauthnChallenges = new SqliteWebauthnChallengeRepository(database.db);
  const appSignInCodes = new SqliteAppSignInCodeRepository(database.db);
  const codeHasher = new SecretKeyRecoveryCodeHasher(dependencies.secretKey);
  const keeper = new SecondFactorKeeper({
    factors,
    codes,
    challenges: challengeRepository,
    webauthnChallenges,
    totpSecrets: new SecretKeySealer(dependencies.secretKey, "totp-secret"),
    codeHasher,
    audit,
  });
  const enrolments = new TotpEnrolments({
    sealer: new SecretKeySealer(dependencies.secretKey, "enrolment"),
    qrCodes: new SvgQrCodeRenderer(),
    clock,
  });
  const signInChallenges = new SignInChallenges({
    challenges: challengeRepository,
    factors,
    codes,
    tokens,
    clock,
  });
  const passkeyCeremonies = new PasskeyCeremonies({
    challenges: webauthnChallenges,
    factors,
    members,
    verifier:
      dependencies.passkeyVerifier ??
      new SimpleWebauthnPasskeys(origin, dependencies.trustedAndroidApps ?? []),
    clock,
  });

  const ssoProviderRepository = new SqliteSsoProviderRepository(database.db);
  const ssoLinks = new SqliteSsoLinkRepository(database.db);
  const ssoFlowRepository = new SqliteSsoFlowRepository(database.db);
  const ssoProtocol = dependencies.ssoProtocol ?? unavailableSsoProtocol;
  const googleSignInNonces = new SqliteGoogleSignInNonceRepository(database.db);
  const googleServerClientId = dependencies.googleServerClientId ?? "";
  const ssoProviders = new SsoProviders({
    providers: ssoProviderRepository,
    secrets: new SecretKeySealer(dependencies.secretKey, "sso-client-secret"),
    origin,
  });
  const counter = new SignInMethodCounter([
    { countFor: (familyId, memberId) => ssoLinks.countForMember(familyId, memberId) },
    {
      countFor: (familyId, memberId) =>
        factors.listForMember(familyId, memberId).filter((factor) => factor.kind === "passkey")
          .length,
    },
  ]);

  const memberRemover = new MemberRemover({
    assistants,
    members,
    sessions,
    keeper,
    ssoLinks,
    ssoFlows: ssoFlowRepository,
    links,
    emailConfirmations: emailConfirmationRepository,
    invitations,
    avatarFiles,
    memberData: dependencies.memberData,
    notifier,
    membersChanged,
    transactions,
    clock,
    audit,
  });

  const starter = new SessionStarter({ sessions, tokens, clock, lifetimes });
  const inspectSetupLink = new InspectSetupLink({ links, members, tokens, clock });
  const inspectInvitation = new InspectInvitation({ invitations, tokens, clock });
  const setupLinks = new MemberSetupLinks({ links, tokens, clock, publicOrigin: origin, audit });
  const listMembers = new ListMembers(members);
  const attempts = new SignInAttempts(
    new SignInThrottle({
      clock,
      addressRules: () => {
        const settings = securitySettings.current();
        return [
          { limit: settings.signInFailuresPerMinute, windowMs: MINUTE_MS },
          { limit: settings.signInFailuresPerHour, windowMs: HOUR_MS },
        ];
      },
    }),
    audit,
  );
  const joining = new InvitationJoining({
    invitations,
    members,
    clock,
    audit,
    profilesChanged: dependencies.memberProfiles,
  });
  const ssoFlowDependencies: SsoFlowDependencies = {
    flows: ssoFlowRepository,
    providers: ssoProviderRepository,
    ssoProviders,
    links: ssoLinks,
    members,
    sessions,
    invitations,
    inspectInvitation,
    joining,
    membersChanged,
    starter,
    challenges: signInChallenges,
    attempts,
    verifiers: new SecretKeySealer(dependencies.secretKey, "sso-flow"),
    protocol: ssoProtocol,
    tokens,
    transactions,
    clock,
    audit,
    lifetimes,
  };
  const services = {
    signIn: new SignIn({ members, hasher, starter, attempts, challenges: signInChallenges, audit }),
    verifySecondFactor: new VerifySecondFactor({
      challenges: signInChallenges,
      challengeRepository,
      members,
      factors,
      codes,
      codeHasher,
      keeper,
      passkeys: passkeyCeremonies,
      starter,
      attempts,
      transactions,
      clock,
      audit,
    }),
    signInChallenges,
    signOut: new SignOut(sessions, notifier, audit),
    confirmSignIn: new ConfirmSignIn({
      members,
      sessions,
      hasher,
      tokens,
      clock,
      attempts,
      audit,
      lifetimes,
    }),
    listSessions: new ListSessions({ sessions, clock, lifetimes }),
    endSession: new EndSession({ sessions, notifier, audit }),
    endAllSessions: new EndAllSessions({ sessions, notifier, audit }),
    sessionStatus: new SessionStatus(members, adminEnrolments),
    inspectSetupLink,
    completeSetup: new CompleteSetup({
      assistants,
      inspect: inspectSetupLink,
      members,
      links,
      sessions,
      notifier,
      hasher,
      starter,
      transactions,
      clock,
      audit,
      family: familyProfile,
      enrolments,
      keeper,
      passkeys: passkeyCeremonies,
      profilesChanged: dependencies.memberProfiles,
      adminEnrolments,
      membersChanged,
    }),
    startSetupSecondFactor: new StartSetupSecondFactor({
      inspect: inspectSetupLink,
      enrolments,
      family: familyProfile,
    }),
    checkSetupSecondFactor: new CheckSetupSecondFactor({ inspect: inspectSetupLink, enrolments }),
    familyProfile,
    listMembers,
    addMember: new AddMember({
      members,
      setupLinks,
      transactions,
      clock,
      audit,
      profilesChanged: dependencies.memberProfiles,
      membersChanged,
    }),
    createInvitation: new CreateInvitation({
      invitations,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
      audit,
      emailing: invitationEmailing,
    }),
    sendInvitationEmail: new SendInvitationEmail({
      invitations,
      tokens,
      clock,
      publicOrigin: origin,
      emailing: invitationEmailing,
    }),
    listInvitations: new ListInvitations({ invitations, clock }),
    revokeInvitation: new RevokeInvitation({ invitations, transactions, clock, audit }),
    inspectInvitation,
    acceptInvitation: new AcceptInvitation({
      inspect: inspectInvitation,
      joining,
      hasher,
      starter,
      transactions,
      passkeys: passkeyCeremonies,
      keeper,
      clock,
      membersChanged,
    }),
    issueMemberSetupLink: new IssueMemberSetupLink({ members, setupLinks, transactions, clock }),
    setOneTimePassword: new SetOneTimePassword({
      assistants,
      members,
      sessions,
      notifier,
      hasher,
      transactions,
      clock,
      audit,
      membersChanged,
    }),
    replaceOneTimePassword: new ReplaceOneTimePassword({
      members,
      sessions,
      notifier,
      hasher,
      transactions,
      audit,
    }),
    setAdmin: new SetAdmin({
      members,
      secondFactors: keeper,
      transactions,
      clock,
      audit,
      membersChanged,
    }),
    setMemberDisabled: new SetMemberDisabled({
      assistants,
      members,
      sessions,
      notifier,
      transactions,
      clock,
      audit,
      membersChanged,
    }),
    leaveFamily: new LeaveFamily({ remover: memberRemover, members }),
    removeMember: new RemoveMember({ remover: memberRemover, members }),
    readProfile: new ReadProfile(members),
    updateProfile: new UpdateProfile({
      members,
      transactions,
      clock,
      audit,
      family: familyProfile,
      timeZonesChanged: dependencies.memberTimeZones,
      profilesChanged: dependencies.memberProfiles,
      membersChanged,
    }),
    changeEmail: new ChangeEmail({
      members,
      confirmations: emailConfirmations,
      transactions,
      clock,
      audit,
    }),
    sendEmailConfirmation: new SendEmailConfirmation({
      members,
      confirmations: emailConfirmations,
      transactions,
    }),
    confirmEmail: new ConfirmEmail({
      confirmations: emailConfirmationRepository,
      members,
      tokens,
      transactions,
      clock,
      audit,
    }),
    useLinkedEmail: new UseLinkedEmail({
      members,
      links: ssoLinks,
      confirmations: emailConfirmations,
      transactions,
      clock,
      audit,
    }),
    emailConfirmations,
    setAvatar: new SetAvatar({
      members,
      files: avatarFiles,
      processor: dependencies.avatarProcessor,
      transactions,
      audit,
      membersChanged,
    }),
    removeAvatar: new RemoveAvatar({
      members,
      files: avatarFiles,
      transactions,
      audit,
      membersChanged,
    }),
    getMemberPermissions: new GetMemberPermissions({
      members,
      permissions: dependencies.modulePermissions,
    }),
    setMemberPermissions: new SetMemberPermissions({
      members,
      permissions: dependencies.modulePermissions,
      clock,
    }),
    release: dependencies.release,
    manageConnections: new ManageConnections({
      connections,
      tokens,
      notifier,
      connectionPlaces: dependencies.connectionPlaces ?? noConnectionPlacesNotice,
      transactions,
      clock,
      audit,
    }),
    readThisConnection: new ReadThisConnection(connections),
    manageAssistantSettings: new ManageAssistantSettings({
      settings: assistantSettings,
      ender: assistants,
      transactions,
      clock,
      audit,
    }),
    ownAssistants: new OwnAssistants({
      connections,
      offers: assistantOffers,
      ender: assistants,
      transactions,
      clock,
      audit,
    }),
    assistantSignIn: new AssistantSignIn({
      clients: assistantClients,
      codes: assistantCodes,
      metadata:
        dependencies.assistants === undefined
          ? unavailableClientMetadata
          : new FetchedClientMetadataSource(dependencies.assistants.outgoingFetch),
      offers: assistantOffers,
      sessions,
      tokens,
      transactions,
      clock,
      origin,
    }),
    assistantsAddress: mcpAddress(origin),
    endMemberSessions: new EndMemberSessions({
      assistants,
      members,
      sessions,
      notifier,
      transactions,
      clock,
      audit,
    }),
    listSignInMethods: new ListSignInMethods({ members, factors, codes, links: ssoLinks }),
    startTotpEnrolment: new StartTotpEnrolment({ members, enrolments, clock }),
    addTotp: new AddTotp({ members, keeper, enrolments, transactions, clock }),
    removeSecondFactor: new RemoveSecondFactor({
      members,
      factors,
      keeper,
      counter,
      transactions,
      clock,
    }),
    regenerateRecoveryCodes: new RegenerateRecoveryCodes({
      members,
      factors,
      keeper,
      transactions,
      clock,
    }),
    changePassword: new ChangePassword({
      members,
      sessions,
      notifier,
      hasher,
      tokens,
      transactions,
      clock,
      audit,
      lifetimes,
    }),
    removePassword: new RemovePassword({ members, counter, transactions, clock, audit }),
    ssoProviderSettings: new SsoProviderSettingsService({
      providers: ssoProviderRepository,
      links: ssoLinks,
      ssoProviders,
      protocol: ssoProtocol,
      transactions,
      clock,
      audit,
      allowLoopbackIssuer: dependencies.allowLoopbackSsoIssuer ?? false,
    }),
    listEnabledSsoProviders: new ListEnabledSsoProviders({
      providers: ssoProviderRepository,
      googleServerClientId,
    }),
    startSsoFlow: new StartSsoFlow(ssoFlowDependencies),
    completeSsoFlow: new CompleteSsoFlow(ssoFlowDependencies),
    receiveSsoFormPost: new ReceiveSsoFormPost(ssoFlowDependencies),
    listMemberSsoLinks: new ListMemberSsoLinks({ members, links: ssoLinks }),
    unlinkSso: new UnlinkSso({ members, links: ssoLinks, counter, transactions, clock, audit }),
    signInMethods: counter,
    startPasskeySignIn: new StartPasskeySignIn({ ceremonies: passkeyCeremonies, attempts }),
    signInWithPasskey: new SignInWithPasskey({
      members,
      ceremonies: passkeyCeremonies,
      starter,
      attempts,
      transactions,
      audit,
    }),
    startPasskeySecondFactor: new StartPasskeySecondFactor({
      challenges: signInChallenges,
      ceremonies: passkeyCeremonies,
    }),
    startPasskeyConfirm: new StartPasskeyConfirm(passkeyCeremonies),
    confirmSignInWithPasskey: new ConfirmSignInWithPasskey({
      members,
      sessions,
      ceremonies: passkeyCeremonies,
      tokens,
      attempts,
      transactions,
      clock,
      audit,
      lifetimes,
    }),
    startPasskeyRegistration: new StartPasskeyRegistration({
      members,
      factors,
      ceremonies: passkeyCeremonies,
      clock,
    }),
    addPasskey: new AddPasskey({
      members,
      factors,
      ceremonies: passkeyCeremonies,
      keeper,
      transactions,
      clock,
    }),
    renamePasskey: new RenamePasskey({ members, factors, transactions, clock, audit }),
    startSetupPasskey: new StartSetupPasskey({
      inspect: inspectSetupLink,
      ceremonies: passkeyCeremonies,
    }),
    startJoinPasskey: new StartJoinPasskey({
      inspect: inspectInvitation,
      ceremonies: passkeyCeremonies,
    }),
    issueAppSignInCode: new IssueAppSignInCode({
      codes: appSignInCodes,
      tokens,
      transactions,
      clock,
      audit,
      allowedRedirectUris: dependencies.allowedAppRedirectUris,
    }),
    exchangeAppSignInCode: new ExchangeAppSignInCode({
      codes: appSignInCodes,
      members,
      sessions,
      starter,
      attempts,
      notifier,
      tokens,
      transactions,
      clock,
      audit,
    }),
    issueGoogleSignInNonce: new IssueGoogleSignInNonce({
      nonces: googleSignInNonces,
      providers: ssoProviderRepository,
      attempts,
      tokens,
      clock,
      googleServerClientId,
    }),
    signInWithGoogleAccount: new SignInWithGoogleAccount({
      nonces: googleSignInNonces,
      providers: ssoProviderRepository,
      links: ssoLinks,
      members,
      verifier: dependencies.googleIdTokenVerifier ?? unavailableGoogleIdTokenVerifier,
      challenges: signInChallenges,
      starter,
      attempts,
      tokens,
      transactions,
      clock,
      audit,
      googleServerClientId,
    }),
  };

  return {
    handlers: createAccountsHandlers(services, clock),
    callers: sessionCallerResolver(
      new ResolveSession({
        sessions,
        members,
        adminEnrolments,
        tokens,
        notifier,
        clock,
        lifetimes,
      }),
      new ResolveConnection({ connections, tokens, clock }),
    ),
    assistants: {
      resolve: (familyId, accessToken) => resolveAssistant.execute(familyId, accessToken),
    },
    registerOAuthRoutes: (app, countRequest) =>
      registerOAuthRoutes(
        app,
        {
          registerAssistantClient: new RegisterAssistantClient({
            clients: assistantClients,
            clock,
          }),
          assistantTokens: new AssistantTokens(assistantTokensDependencies),
        },
        { origin, clock, countRequest },
      ),
    removeEndedAssistants: new RemoveEndedAssistants(assistantTokensDependencies),
    issueFirstAdminSetupLink: new IssueFirstAdminSetupLink({
      members,
      links,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
      audit,
    }),
    resetAdmin: new ResetAdmin({
      assistants,
      members,
      sessions,
      links,
      secondFactors: keeper,
      notifier,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
      audit,
      alert: dependencies.adminResetAlert,
    }),
    listMembers,
    removeEndedSessions: new RemoveEndedSessions({
      sessions,
      appSignInCodes,
      notifier,
      clock,
      lifetimes,
    }),
    sessionIds: (familyId) => sessions.listIds(familyId),
    connectionsById: (familyId, connectionIds) =>
      new Map(
        connections
          .listByIds(familyId, connectionIds)
          .map(({ id, name, memberId }) => [id, { id, name, memberId }]),
      ),
    connectionsThatMayKnowWhoIsHome: (familyId) =>
      connections
        .listActive(familyId)
        .filter(({ abilities }) => abilities.knowWhoIsHome)
        .map(({ id, name }) => ({ id, name })),
    ownAppSessionIds: (familyId, memberId) =>
      sessions
        .listForMember(familyId, memberId)
        .filter((session) => session.client === "app")
        .filter((session) => !hasEnded(session, lifetimes(), clock.now()))
        .map((session) => session.id),
    signInChallenges,
    removeEndedSsoFlows: new RemoveEndedSsoFlows({ flows: ssoFlowRepository, clock }),
    removeEndedEmailConfirmations: new RemoveEndedEmailConfirmations({
      confirmations: emailConfirmationRepository,
      clock,
    }),
    confirmedEmailOf: (familyId, memberId) => {
      const member = members.findById(familyId, memberId);
      return member === undefined || member.removedAt !== null ? null : member.email;
    },
    removeEndedGoogleSignInNonces: new RemoveEndedGoogleSignInNonces({
      nonces: googleSignInNonces,
      clock,
    }),
    passkeyCeremonies,
  };
}
