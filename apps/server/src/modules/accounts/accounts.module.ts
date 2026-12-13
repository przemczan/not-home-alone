import type { Clock } from "../../platform/clock.ts";
import type { Database } from "../../platform/database/open.ts";
import type { CallerResolver } from "../../platform/http/caller.ts";
import type { RouteHandlers } from "../../platform/http/routes.ts";
import type { SecuritySettings } from "../../platform/security/security-settings.ts";
import type { FileStorage } from "../../platform/storage/file-storage.ts";
import { Argon2PasswordHasher } from "./adapters/crypto/argon2-password-hasher.ts";
import { RandomTokenGenerator } from "./adapters/crypto/random-token-generator.ts";
import {
  SecretKeyRecoveryCodeHasher,
  SecretKeySealer,
} from "./adapters/crypto/secret-key-crypto.ts";
import { SvgQrCodeRenderer } from "./adapters/crypto/svg-qr-code-renderer.ts";
import {
  createAccountsHandlers,
  sessionCallerResolver,
} from "./adapters/http/accounts-handlers.ts";
import { SharpAvatarProcessor } from "./adapters/images/sharp-avatar-processor.ts";
import { SqliteInvitationRepository } from "./adapters/sqlite/sqlite-invitation-repository.ts";
import { SqliteMemberRepository } from "./adapters/sqlite/sqlite-member-repository.ts";
import { SqliteRecoveryCodeRepository } from "./adapters/sqlite/sqlite-recovery-code-repository.ts";
import { SqliteSecondFactorRepository } from "./adapters/sqlite/sqlite-second-factor-repository.ts";
import { SqliteSessionRepository } from "./adapters/sqlite/sqlite-session-repository.ts";
import { SqliteSetupLinkRepository } from "./adapters/sqlite/sqlite-setup-link-repository.ts";
import { SqliteSignInChallengeRepository } from "./adapters/sqlite/sqlite-sign-in-challenge-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { StorageAvatarFiles } from "./adapters/storage/storage-avatar-files.ts";
import { AcceptInvitation } from "./application/accept-invitation.ts";
import { AddMember } from "./application/add-member.ts";
import { RemoveAvatar, SetAvatar } from "./application/avatars.ts";
import { ChangeEmail } from "./application/change-email.ts";
import { CompleteSetup } from "./application/complete-setup.ts";
import { ConfirmSignIn } from "./application/confirm-sign-in.ts";
import { CreateInvitation } from "./application/create-invitation.ts";
import { EndAllSessions } from "./application/end-all-sessions.ts";
import { EndMemberSessions } from "./application/end-member-sessions.ts";
import { EndSession } from "./application/end-session.ts";
import { InspectInvitation } from "./application/inspect-invitation.ts";
import { InspectSetupLink } from "./application/inspect-setup-link.ts";
import { IssueFirstAdminSetupLink } from "./application/issue-first-admin-setup-link.ts";
import { IssueMemberSetupLink } from "./application/issue-member-setup-link.ts";
import { ListInvitations } from "./application/list-invitations.ts";
import { ListMembers } from "./application/list-members.ts";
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
import { RemoveEndedSessions } from "./application/remove-ended-sessions.ts";
import { ReplaceOneTimePassword } from "./application/replace-one-time-password.ts";
import { ResetAdmin } from "./application/reset-admin.ts";
import { ResolveSession } from "./application/resolve-session.ts";
import { RevokeInvitation } from "./application/revoke-invitation.ts";
import { SecondFactorKeeper } from "./application/second-factor-keeper.ts";
import { SignInChallenges, VerifySecondFactor } from "./application/second-factor-sign-in.ts";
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
import { SignInThrottle } from "./application/sign-in-throttle.ts";
import { SignOut } from "./application/sign-out.ts";
import { TotpEnrolments } from "./application/totp-enrolment.ts";
import { UpdateProfile } from "./application/update-profile.ts";
import { sessionLifetimesFromMinutes, type SessionLifetimes } from "./domain/session.ts";
import type { AuditRecorder } from "./ports/audit-recorder.ts";
import type { AvatarProcessor } from "./ports/avatar-processor.ts";
import type { FamilyProfile } from "./ports/family-profile.ts";
import type { ModulePermissionsPort } from "./ports/module-permissions.ts";
import type { PasswordHasher } from "./ports/password-hasher.ts";
import type { SessionEndedNotifier } from "./ports/session-ended-notifier.ts";

export interface AccountsModuleDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  readonly sessionEnded: SessionEndedNotifier;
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
  /** sharp by default; tests may pass one that pretends a photo is larger. */
  readonly avatarProcessor?: AvatarProcessor;
  /** The family's name and time zone, which the platform keeps. */
  readonly familyProfile: FamilyProfile;
  /** Members' permissions on modules, which the platform keeps; accounts decides who sets them. */
  readonly modulePermissions: ModulePermissionsPort;
  /**
   * The instance's secret key (docs/installation/decisions/0008-secret-key-in-archives.md), which
   * seals second factors' secrets and keys recovery codes' HMACs.
   */
  readonly secretKey: Uint8Array;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Accounts as the rest of the server uses it. */
export interface AccountsModule {
  readonly handlers: RouteHandlers;
  readonly callers: CallerResolver;
  readonly issueFirstAdminSetupLink: IssueFirstAdminSetupLink;
  /** The server's `reset-admin` command. */
  readonly resetAdmin: ResetAdmin;
  readonly listMembers: ListMembers;
  /** Sweeps the sessions that ended; the server runs it every hour. */
  readonly removeEndedSessions: RemoveEndedSessions;
  /** Sweeps the sign-ins that waited for a second factor too long; the server runs it every hour. */
  readonly signInChallenges: SignInChallenges;
}

/** The composition root of accounts: members, sessions and set-up links. */
export function createAccountsModule(dependencies: AccountsModuleDependencies): AccountsModule {
  const { database, clock, origin, audit, securitySettings, familyProfile } = dependencies;
  const lifetimes = (): SessionLifetimes =>
    sessionLifetimesFromMinutes(securitySettings.sessionLifetimes());
  const members = new SqliteMemberRepository(database.db);
  const sessions = new SqliteSessionRepository(database.db);
  const links = new SqliteSetupLinkRepository(database.db);
  const invitations = new SqliteInvitationRepository(database.db);
  const transactions = new SqliteTransactionRunner(database.sqlite);
  const hasher = dependencies.passwordHasher ?? new Argon2PasswordHasher();
  const tokens = new RandomTokenGenerator();
  const notifier = dependencies.sessionEnded;
  // Its deletions run on the connection accounts' transactions run on, so they are part of them.
  const avatarFiles = new StorageAvatarFiles(dependencies.files, database.db);
  const avatarProcessor = dependencies.avatarProcessor ?? new SharpAvatarProcessor();
  const factors = new SqliteSecondFactorRepository(database.db);
  const codes = new SqliteRecoveryCodeRepository(database.db);
  const challengeRepository = new SqliteSignInChallengeRepository(database.db);
  const codeHasher = new SecretKeyRecoveryCodeHasher(dependencies.secretKey);
  const keeper = new SecondFactorKeeper({
    factors,
    codes,
    challenges: challengeRepository,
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
    tokens,
    clock,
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
    sessionStatus: new SessionStatus(members, factors),
    inspectSetupLink,
    completeSetup: new CompleteSetup({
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
    }),
    startSetupSecondFactor: new StartSetupSecondFactor({
      inspect: inspectSetupLink,
      enrolments,
      family: familyProfile,
    }),
    checkSetupSecondFactor: new CheckSetupSecondFactor({ inspect: inspectSetupLink, enrolments }),
    familyProfile,
    listMembers,
    addMember: new AddMember({ members, setupLinks, transactions, clock, audit }),
    createInvitation: new CreateInvitation({
      invitations,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
      audit,
    }),
    listInvitations: new ListInvitations({ invitations, clock }),
    revokeInvitation: new RevokeInvitation({ invitations, transactions, clock, audit }),
    inspectInvitation,
    acceptInvitation: new AcceptInvitation({
      inspect: inspectInvitation,
      invitations,
      members,
      hasher,
      starter,
      transactions,
      clock,
      audit,
    }),
    issueMemberSetupLink: new IssueMemberSetupLink({ members, setupLinks, transactions, clock }),
    setOneTimePassword: new SetOneTimePassword({
      members,
      sessions,
      notifier,
      hasher,
      transactions,
      clock,
      audit,
    }),
    replaceOneTimePassword: new ReplaceOneTimePassword({
      members,
      sessions,
      notifier,
      hasher,
      transactions,
      audit,
    }),
    setAdmin: new SetAdmin({ members, transactions, clock, audit }),
    setMemberDisabled: new SetMemberDisabled({
      members,
      sessions,
      notifier,
      transactions,
      clock,
      audit,
    }),
    readProfile: new ReadProfile(members),
    updateProfile: new UpdateProfile({ members, transactions, clock, audit }),
    changeEmail: new ChangeEmail({ members, transactions, clock, audit }),
    setAvatar: new SetAvatar({
      members,
      files: avatarFiles,
      processor: avatarProcessor,
      transactions,
      audit,
    }),
    removeAvatar: new RemoveAvatar({ members, files: avatarFiles, transactions, audit }),
    getMemberPermissions: new GetMemberPermissions({
      members,
      permissions: dependencies.modulePermissions,
    }),
    setMemberPermissions: new SetMemberPermissions({
      members,
      permissions: dependencies.modulePermissions,
      clock,
    }),
    endMemberSessions: new EndMemberSessions({
      members,
      sessions,
      notifier,
      transactions,
      clock,
      audit,
    }),
    listSignInMethods: new ListSignInMethods({ members, factors, codes }),
    startTotpEnrolment: new StartTotpEnrolment({ members, enrolments, clock }),
    addTotp: new AddTotp({ members, keeper, enrolments, transactions, clock }),
    removeSecondFactor: new RemoveSecondFactor({ members, factors, keeper, transactions, clock }),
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
    removePassword: new RemovePassword({ members, transactions, clock, audit }),
  };

  return {
    handlers: createAccountsHandlers(services, clock),
    callers: sessionCallerResolver(
      new ResolveSession({ sessions, members, factors, tokens, notifier, clock, lifetimes }),
    ),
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
    }),
    listMembers,
    removeEndedSessions: new RemoveEndedSessions({ sessions, notifier, clock, lifetimes }),
    signInChallenges,
  };
}
