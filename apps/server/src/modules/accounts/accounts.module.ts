import type { Clock } from "../../platform/clock.ts";
import type { Database } from "../../platform/database/open.ts";
import type { CallerResolver } from "../../platform/http/caller.ts";
import type { RouteHandlers } from "../../platform/http/routes.ts";
import type { SecuritySettings } from "../../platform/security/security-settings.ts";
import { Argon2PasswordHasher } from "./adapters/crypto/argon2-password-hasher.ts";
import { RandomTokenGenerator } from "./adapters/crypto/random-token-generator.ts";
import {
  createAccountsHandlers,
  sessionCallerResolver,
} from "./adapters/http/accounts-handlers.ts";
import { SqliteMemberRepository } from "./adapters/sqlite/sqlite-member-repository.ts";
import { SqliteSessionRepository } from "./adapters/sqlite/sqlite-session-repository.ts";
import { SqliteSetupLinkRepository } from "./adapters/sqlite/sqlite-setup-link-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddMember } from "./application/add-member.ts";
import { CompleteSetup } from "./application/complete-setup.ts";
import { ConfirmSignIn } from "./application/confirm-sign-in.ts";
import { EndAllSessions } from "./application/end-all-sessions.ts";
import { EndSession } from "./application/end-session.ts";
import { InspectSetupLink } from "./application/inspect-setup-link.ts";
import { IssueFirstAdminSetupLink } from "./application/issue-first-admin-setup-link.ts";
import { ListMembers } from "./application/list-members.ts";
import { ListSessions } from "./application/list-sessions.ts";
import { RemoveEndedSessions } from "./application/remove-ended-sessions.ts";
import { ResolveSession } from "./application/resolve-session.ts";
import { SessionStarter } from "./application/session-starter.ts";
import { SessionStatus } from "./application/session-status.ts";
import { SignIn } from "./application/sign-in.ts";
import { SignInAttempts } from "./application/sign-in-attempts.ts";
import { SignInThrottle } from "./application/sign-in-throttle.ts";
import { SignOut } from "./application/sign-out.ts";
import { sessionLifetimesFromMinutes, type SessionLifetimes } from "./domain/session.ts";
import type { AuditRecorder } from "./ports/audit-recorder.ts";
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
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Accounts as the rest of the server uses it. */
export interface AccountsModule {
  readonly handlers: RouteHandlers;
  readonly callers: CallerResolver;
  readonly issueFirstAdminSetupLink: IssueFirstAdminSetupLink;
  readonly listMembers: ListMembers;
  /** Sweeps the sessions that ended; the server runs it every hour. */
  readonly removeEndedSessions: RemoveEndedSessions;
}

/** The composition root of accounts: members, sessions and set-up links. */
export function createAccountsModule(dependencies: AccountsModuleDependencies): AccountsModule {
  const { database, clock, origin, audit, securitySettings } = dependencies;
  const lifetimes = (): SessionLifetimes =>
    sessionLifetimesFromMinutes(securitySettings.sessionLifetimes());
  const members = new SqliteMemberRepository(database.db);
  const sessions = new SqliteSessionRepository(database.db);
  const links = new SqliteSetupLinkRepository(database.db);
  const transactions = new SqliteTransactionRunner(database.sqlite);
  const hasher = dependencies.passwordHasher ?? new Argon2PasswordHasher();
  const tokens = new RandomTokenGenerator();
  const notifier = dependencies.sessionEnded;

  const starter = new SessionStarter({ sessions, tokens, clock, lifetimes });
  const inspectSetupLink = new InspectSetupLink({ links, members, tokens, clock });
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
    signIn: new SignIn({ members, hasher, starter, attempts, audit }),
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
    sessionStatus: new SessionStatus(members),
    inspectSetupLink,
    completeSetup: new CompleteSetup({
      inspect: inspectSetupLink,
      members,
      links,
      hasher,
      starter,
      transactions,
      clock,
      audit,
    }),
    listMembers,
    addMember: new AddMember({
      members,
      links,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
      audit,
    }),
  };

  return {
    handlers: createAccountsHandlers(services, clock),
    callers: sessionCallerResolver(
      new ResolveSession({ sessions, members, tokens, notifier, clock, lifetimes }),
    ),
    issueFirstAdminSetupLink: new IssueFirstAdminSetupLink({
      members,
      links,
      tokens,
      transactions,
      clock,
      publicOrigin: origin,
    }),
    listMembers,
    removeEndedSessions: new RemoveEndedSessions({ sessions, notifier, clock, lifetimes }),
  };
}
