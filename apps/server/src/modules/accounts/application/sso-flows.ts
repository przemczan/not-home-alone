import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { InvitationInvalid, SsoProviderUnreachable, UsernameTaken } from "../domain/errors.ts";
import { isUsable } from "../domain/invitation.ts";
import { normalizeDisplayName, normalizeUsername, type Member } from "../domain/member.ts";
import { hasEnded, type SessionLifetimes } from "../domain/session.ts";
import {
  isInstancePath,
  isIssuerOfProvider,
  linkEmailOf,
  SSO_FLOW_LIFETIME_MS,
  withError,
  type SsoFlow,
  type SsoFlowPurpose,
  type SsoLink,
  type SsoProvider,
} from "../domain/sso.ts";
import type {
  AuditOrigin,
  AuditRecorder,
  SsoSignInFailureReason,
} from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { SecretSealer } from "../ports/second-factor-crypto.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import {
  SsoDiscoveryFailedError,
  SsoExchangeFailedError,
  type SsoIdentity,
  type SsoProtocol,
} from "../ports/sso-protocol.ts";
import {
  SsoIdentityTaken,
  type SsoFlowRepository,
  type SsoLinkRepository,
  type SsoProviderRepository,
} from "../ports/sso-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { InvitationJoining } from "./accept-invitation.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { InspectInvitation } from "./inspect-invitation.ts";
import type { SignInChallenges } from "./second-factor-sign-in.ts";
import {
  renewalToken,
  signedInWith,
  type SessionStarter,
  type SignedIn,
} from "./session-starter.ts";
import type { SignInAttempts } from "./sign-in-attempts.ts";
import { familyLinkOf, signInMatchOf } from "./sso-links.ts";
import type { SsoProviders } from "./sso-providers.ts";

/** The pages the callback sends the browser back to. */
const SIGN_IN_PAGE = "/sign-in";
const SIGN_IN_METHODS_PAGE = "/account/sign-in-methods";
const JOIN_PAGE = "/join";
/** The join page once the member is made, which offers the mobile app before going home. */
const JOINED_PAGE = `${JOIN_PAGE}?joined=true`;
const HOME_PAGE = "/";

/** A flow started: the provider's page to go to, and the token the flow's cookie holds. */
export interface StartedSsoFlow {
  readonly url: string;
  readonly flowToken: string;
}

/** Where the callback sends the browser, and what it sets on the way. */
export interface SsoOutcome {
  /** A path on this instance, with `?error=` when the flow failed. */
  readonly location: string;
  /** A session started or renewed, whose cookie the answer sets. */
  readonly signedIn?: SignedIn;
  /** A sign-in waiting for its second factor, whose token the challenge cookie holds. */
  readonly challengeToken?: string;
}

/** What the provider sent back to the callback. */
export interface SsoCallbackQuery {
  readonly code?: string | undefined;
  readonly state?: string | undefined;
  readonly iss?: string | undefined;
  readonly error?: string | undefined;
  /**
   * The reference {@link ReceiveSsoFormPost} gave the answer the provider posted, which then stands
   * for the query.
   */
  readonly posted?: string | undefined;
}

/**
 * What a provider posted to the callback (`response_mode=form_post`), such as Apple's: the
 * callback's fields, and Apple's `user` with the name on a first sign-in.
 */
export interface SsoPostedAnswer {
  readonly code?: string | undefined;
  readonly state?: string | undefined;
  readonly error?: string | undefined;
  readonly user?: string | undefined;
}

const postedAnswerFields = ["code", "state", "error", "user"] as const;

/** The signed-in member who starts a flow, in the session they start it from. */
export interface SessionActor extends Actor {
  readonly sessionId: string;
}

/** What starting and completing a flow both read. */
export interface SsoFlowDependencies {
  readonly flows: SsoFlowRepository;
  readonly providers: SsoProviderRepository;
  readonly ssoProviders: SsoProviders;
  readonly links: SsoLinkRepository;
  readonly members: MemberRepository;
  readonly sessions: SessionRepository;
  readonly invitations: InvitationRepository;
  readonly inspectInvitation: InspectInvitation;
  readonly joining: InvitationJoining;
  /** Told once a member who joined with an invitation committed. */
  readonly membersChanged: MembersChangedPublisher;
  readonly starter: SessionStarter;
  readonly challenges: SignInChallenges;
  readonly attempts: SignInAttempts;
  /** Seals a flow's PKCE code verifier, for the flow's id. */
  readonly verifiers: SecretSealer;
  readonly protocol: SsoProtocol;
  readonly tokens: TokenGenerator;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly audit: AuditRecorder;
  readonly lifetimes: () => SessionLifetimes;
}

/** What a flow keeps for its purpose besides the provider. */
interface FlowStart {
  readonly familyId: string;
  readonly purpose: SsoFlowPurpose;
  readonly memberId?: string;
  readonly sessionId?: string;
  readonly invitationId?: string;
  readonly joinUsername?: string;
  readonly joinDisplayName?: string;
  readonly sharedDevice?: boolean;
  readonly returnTo?: string | undefined;
}

/**
 * Starts a round trip to an enabled provider (docs/accounts-and-access/decisions/0002-sso-providers.md):
 * a flow of 10 minutes with its state, nonce and PKCE verifier, known to the browser only by the
 * token of its cookie, and the provider's page to send the browser to. A sign-in, linking a
 * provider, confirming a sign-in and joining with an invitation each start one.
 */
export class StartSsoFlow {
  readonly #dependencies: SsoFlowDependencies;

  constructor(dependencies: SsoFlowDependencies) {
    this.#dependencies = dependencies;
  }

  /** Signing in, within the per-address limit on failed sign-ins. */
  async signIn(
    familyId: string,
    providerId: string,
    options: { readonly sharedDevice: boolean; readonly returnTo?: string | undefined },
    origin: AuditOrigin,
  ): Promise<StartedSsoFlow> {
    this.#dependencies.attempts.admitAddress(origin);
    return this.#start(providerId, { familyId, purpose: "sign-in", ...options });
  }

  /** Linking a provider to the signed-in member, which needs a recent sign-in. */
  async link(actor: Actor, providerId: string): Promise<StartedSsoFlow> {
    assertRecentSignIn(actor, this.#dependencies.clock.now());
    const member = ownMember(this.#dependencies.members, actor);
    return this.#start(providerId, {
      familyId: member.familyId,
      purpose: "link",
      memberId: member.id,
    });
  }

  /** Confirming the signed-in member with a linked provider, for the session they are in. */
  async confirm(
    actor: SessionActor,
    providerId: string,
    returnTo: string | undefined,
  ): Promise<StartedSsoFlow> {
    const member = ownMember(this.#dependencies.members, actor);
    return this.#start(providerId, {
      familyId: member.familyId,
      purpose: "confirm",
      memberId: member.id,
      sessionId: actor.sessionId,
      returnTo,
    });
  }

  /**
   * Joining with an invitation instead of a password: throws `InvitationInvalid` for one that
   * can't be used and `UsernameTaken` for a username in use, before the browser leaves.
   */
  async join(
    familyId: string,
    joining: {
      readonly token: string;
      readonly providerId: string;
      readonly username: string;
      readonly displayName: string;
    },
  ): Promise<StartedSsoFlow> {
    const invitation = this.#dependencies.inspectInvitation.execute(familyId, joining.token);
    const username = normalizeUsername(joining.username);
    const displayName = normalizeDisplayName(joining.displayName);
    if (this.#dependencies.members.findByUsername(familyId, username) !== undefined) {
      throw new UsernameTaken();
    }
    return this.#start(joining.providerId, {
      familyId,
      purpose: "join",
      invitationId: invitation.id,
      joinUsername: username,
      joinDisplayName: displayName,
    });
  }

  async #start(providerId: string, start: FlowStart): Promise<StartedSsoFlow> {
    const { ssoProviders, protocol, flows, verifiers, tokens, clock } = this.#dependencies;
    const provider = ssoProviders.enabled(start.familyId, providerId);
    const endpoint = ssoProviders.endpointOf(provider);
    if (endpoint === null) throw new SsoProviderUnreachable();
    const id = randomUUID();
    const codeVerifier = randomToken();
    const state = randomToken();
    const nonce = protocol.usesIdToken(provider.kind) ? randomToken() : null;
    let url: URL;
    try {
      url = await protocol.authorizationUrl(endpoint, {
        redirectUri: ssoProviders.redirectUriOf(provider.id),
        state,
        nonce,
        codeChallenge: createHash("sha256").update(codeVerifier, "ascii").digest("base64url"),
      });
    } catch (error) {
      if (error instanceof SsoDiscoveryFailedError) throw new SsoProviderUnreachable();
      throw error;
    }
    const flowToken = tokens.newToken();
    const returnTo =
      start.returnTo !== undefined && isInstancePath(start.returnTo) ? start.returnTo : null;
    flows.add({
      id,
      familyId: start.familyId,
      flowTokenHash: Buffer.from(tokens.hashOf(flowToken)),
      purpose: start.purpose,
      providerId: provider.id,
      memberId: start.memberId ?? null,
      sessionId: start.sessionId ?? null,
      invitationId: start.invitationId ?? null,
      joinUsername: start.joinUsername ?? null,
      joinDisplayName: start.joinDisplayName ?? null,
      codeVerifierSealed: verifiers.seal(Buffer.from(codeVerifier, "ascii"), id),
      nonce,
      state,
      sharedDevice: start.sharedDevice ?? false,
      returnTo,
      expiresAt: new Date(clock.now().getTime() + SSO_FLOW_LIFETIME_MS),
      usedAt: null,
      postedCallbackSealed: null,
      postedReferenceHash: null,
    });
    return { url: url.href, flowToken };
  }
}

/** A flow taken at its callback, with its provider and the identity the provider vouched for. */
interface ProvenFlow {
  readonly flow: SsoFlow;
  readonly provider: SsoProvider;
  readonly identity: SsoIdentity;
}

/** Why a flow failed before its purpose could run, and the provider when known. */
interface FlowFailure {
  readonly reason: SsoSignInFailureReason;
  readonly providerId: string | null;
  readonly memberId?: string;
}

/**
 * Finishes a flow at its callback, which always answers a redirect. The flow is found by its
 * cookie's token and the callback's provider, works once and within its 10 minutes; the provider
 * checks state, PKCE and nonce through the protocol. A sign-in matches only the provider's
 * (issuer, subject), never an email, and every way it fails looks the same to the browser. Linking,
 * confirming and joining trust what the flow kept, as the session's Strict cookie isn't sent on
 * the provider's cross-site redirect. No audit entry holds a code, token, state, verifier or the
 * provider's email.
 */
export class CompleteSsoFlow {
  readonly #d: SsoFlowDependencies;

  constructor(dependencies: SsoFlowDependencies) {
    this.#d = dependencies;
  }

  async execute(
    familyId: string,
    providerId: string,
    flowToken: string | undefined,
    query: SsoCallbackQuery,
    origin: AuditOrigin,
  ): Promise<SsoOutcome> {
    const proven = await this.#prove(familyId, providerId, flowToken, query);
    if ("reason" in proven) return this.#failed(proven.flow, proven.failure, origin);
    const { purpose } = proven.flow;
    if (purpose === "sign-in") return this.#signIn(proven, origin);
    if (purpose === "link") return this.#link(proven, origin);
    if (purpose === "confirm") return this.#confirm(proven, origin);
    return this.#join(proven, origin);
  }

  /** Takes the flow and exchanges the provider's code: the identity, or why it failed. */
  async #prove(
    familyId: string,
    providerId: string,
    flowToken: string | undefined,
    query: SsoCallbackQuery,
  ): Promise<ProvenFlow | { reason: true; flow: SsoFlow | undefined; failure: FlowFailure }> {
    const { flows, providers, ssoProviders, verifiers, protocol, tokens, clock } = this.#d;
    const known = providers.findById(familyId, providerId);
    const fail = (flow: SsoFlow | undefined, reason: SsoSignInFailureReason) => ({
      reason: true as const,
      flow,
      failure: { reason, providerId: known?.id ?? null },
    });
    const flow =
      flowToken === undefined
        ? undefined
        : flows.findByTokenHash(familyId, Buffer.from(tokens.hashOf(flowToken)));
    if (flow === undefined || flow.providerId !== providerId)
      return fail(undefined, "flow-invalid");
    // Used up before anything else, so a replayed callback finds it used, whatever happens next.
    if (!flows.use(familyId, flow.id, clock.now())) return fail(flow, "flow-invalid");
    const answer = query.posted === undefined ? query : this.#postedAnswerOf(flow, query.posted);
    if (answer === null) return fail(flow, "flow-invalid");
    if (answer.state === undefined || answer.state !== flow.state) {
      return fail(flow, "flow-invalid");
    }
    if (known === undefined || !known.enabled) return fail(flow, "provider-disabled");
    if (answer.error !== undefined || answer.code === undefined) {
      return fail(flow, "provider-error");
    }
    const endpoint = ssoProviders.endpointOf(known);
    const codeVerifier = verifiers.open(flow.codeVerifierSealed, flow.id);
    if (endpoint === null || codeVerifier === null) return fail(flow, "provider-error");
    let identity: SsoIdentity;
    try {
      identity = await protocol.exchange(endpoint, {
        redirectUri: ssoProviders.redirectUriOf(known.id),
        query: definedOf(answer),
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        codeVerifier: codeVerifier.toString("ascii"),
      });
    } catch (error) {
      if (error instanceof SsoExchangeFailedError) return fail(flow, "provider-error");
      throw error;
    }
    if (!isIssuerOfProvider(known.issuer, identity.issuer) || identity.subject === "") {
      return fail(flow, "provider-error");
    }
    return { flow, provider: known, identity };
  }

  /** The answer the provider posted for the flow, when the reference is the flow's; else null. */
  #postedAnswerOf(flow: SsoFlow, reference: string): SsoPostedAnswer | null {
    if (flow.postedCallbackSealed === null || flow.postedReferenceHash === null) return null;
    const hash = postedReferenceHashOf(reference);
    if (
      hash.length !== flow.postedReferenceHash.length ||
      !timingSafeEqual(hash, flow.postedReferenceHash)
    ) {
      return null;
    }
    const opened = this.#d.verifiers.open(flow.postedCallbackSealed, postedContextOf(flow.id));
    return opened === null ? null : postedAnswerOf(opened);
  }

  #signIn({ flow, provider, identity }: ProvenFlow, origin: AuditOrigin): SsoOutcome {
    const { links, challenges, starter, transactions, clock, audit } = this.#d;
    const match = signInMatchOf(this.#d, flow.familyId, identity);
    if (match.kind === "unknown-identity") {
      return this.#failed(flow, { reason: "unknown-identity", providerId: provider.id }, origin);
    }
    const { link, member } = match;
    if (match.kind === "member-disabled") {
      const failure: FlowFailure = {
        reason: "member-disabled",
        providerId: provider.id,
        memberId: member.id,
      };
      return this.#failed(flow, failure, origin);
    }
    links.markUsed(flow.familyId, link.id, clock.now(), linkEmailOf(identity));
    if (challenges.isRequiredFor(member)) {
      // The code step finishes it, as after a password; it records the sign-in then.
      const started = challenges.start(member, flow.sharedDevice, provider.id);
      return { location: SIGN_IN_PAGE, challengeToken: started.challengeToken };
    }
    const signedIn = transactions.run(() => {
      const started = starter.start(member, { sharedDevice: flow.sharedDevice, origin });
      audit.record({
        type: "sign-in.succeeded",
        details: {
          sessionId: started.sessionId,
          sharedDevice: started.sharedDevice,
          method: "sso",
          providerId: provider.id,
        },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return started;
    });
    return { location: returnPathOf(flow), signedIn };
  }

  #link({ flow, provider, identity }: ProvenFlow, origin: AuditOrigin): SsoOutcome {
    const { links, transactions, clock, audit } = this.#d;
    const member = this.#activeMember(flow);
    if (member === undefined) return { location: withError(SIGN_IN_METHODS_PAGE, "sso-failed") };
    if (familyLinkOf(links, flow.familyId, identity) !== undefined) {
      return { location: withError(SIGN_IN_METHODS_PAGE, "already-linked") };
    }
    try {
      transactions.run(() => {
        const link = newLink(member, provider, identity, clock.now());
        links.add(link);
        audit.record({
          type: "sso-link.added",
          details: { linkId: link.id, providerId: provider.id },
          actor: { kind: "member", memberId: member.id },
          targetMemberId: member.id,
          outcome: "succeeded",
          origin,
        });
      });
    } catch (error) {
      // Linked by another callback meanwhile.
      if (error instanceof SsoIdentityTaken) {
        return { location: withError(SIGN_IN_METHODS_PAGE, "already-linked") };
      }
      throw error;
    }
    return { location: SIGN_IN_METHODS_PAGE };
  }

  #confirm({ flow, provider, identity }: ProvenFlow, origin: AuditOrigin): SsoOutcome {
    const { links, sessions, tokens, clock, lifetimes } = this.#d;
    const back = returnPathOf(flow);
    const member = this.#activeMember(flow);
    const now = clock.now();
    const session =
      flow.sessionId === null ? undefined : sessions.findById(flow.familyId, flow.sessionId);
    if (
      member === undefined ||
      session === undefined ||
      session.memberId !== member.id ||
      hasEnded(session, lifetimes(), now)
    ) {
      return this.#confirmFailed(flow, provider, "sso-failed", origin);
    }
    const link = familyLinkOf(links, flow.familyId, identity);
    if (link === undefined || link.memberId !== member.id || link.providerId !== provider.id) {
      return this.#confirmFailed(flow, provider, "not-linked", origin);
    }
    // A new token as for a confirmed password, so a token seen before can't use the renewal.
    const { token, tokenHash } = renewalToken(session, tokens);
    sessions.renew(flow.familyId, session.id, tokenHash, now);
    links.markUsed(flow.familyId, link.id, now, linkEmailOf(identity));
    this.#recordConfirmation(flow, provider.id, "succeeded", origin);
    const renewed = { ...session, tokenHash, recentSignInAt: now, lastUsedAt: now };
    return { location: back, signedIn: signedInWith(renewed, member, token, lifetimes(), now) };
  }

  #join({ flow, provider, identity }: ProvenFlow, origin: AuditOrigin): SsoOutcome {
    const { invitations, joining, links, starter, transactions, clock, audit, membersChanged } =
      this.#d;
    if (familyLinkOf(links, flow.familyId, identity) !== undefined) {
      return joinFailed("already-linked");
    }
    const invitation =
      flow.invitationId === null
        ? undefined
        : invitations.findById(flow.familyId, flow.invitationId);
    if (
      invitation === undefined ||
      !isUsable(invitation, clock.now()) ||
      flow.joinUsername === null ||
      flow.joinDisplayName === null
    ) {
      return joinFailed("invitation-invalid");
    }
    const details = { username: flow.joinUsername, displayName: flow.joinDisplayName };
    try {
      const signedIn = transactions.run(() => {
        const member = joining.join(
          invitation,
          details,
          { method: "sso", providerId: provider.id },
          origin,
        );
        const link = newLink(member, provider, identity, clock.now());
        links.add(link);
        links.markUsed(member.familyId, link.id, clock.now(), link);
        audit.record({
          type: "sso-link.added",
          details: { linkId: link.id, providerId: provider.id },
          actor: { kind: "member", memberId: member.id },
          targetMemberId: member.id,
          outcome: "succeeded",
          origin,
        });
        // Joining asks nothing about the device: it starts an own-device session.
        return starter.start(member, { sharedDevice: false, origin });
      });
      membersChanged.membersChanged(flow.familyId);
      return { location: JOINED_PAGE, signedIn };
    } catch (error) {
      if (error instanceof UsernameTaken) return joinFailed("username-taken");
      if (error instanceof InvitationInvalid) return joinFailed("invitation-invalid");
      if (error instanceof SsoIdentityTaken) return joinFailed("already-linked");
      throw error;
    }
  }

  /** The member who links or confirms, while they may still sign in. */
  #activeMember(flow: SsoFlow): Member | undefined {
    if (flow.memberId === null) return undefined;
    const member = this.#d.members.findById(flow.familyId, flow.memberId);
    return member?.disabledAt === null ? member : undefined;
  }

  /** A flow that failed before its purpose ran: each purpose sends the browser back its own way. */
  #failed(flow: SsoFlow | undefined, failure: FlowFailure, origin: AuditOrigin): SsoOutcome {
    // Without a flow, the browser was most likely signing in.
    if (flow === undefined || flow.purpose === "sign-in")
      return this.#signInFailed(failure, origin);
    if (flow.purpose === "link") return { location: withError(SIGN_IN_METHODS_PAGE, "sso-failed") };
    if (flow.purpose === "join") return joinFailed("sso-failed");
    this.#recordConfirmation(flow, failure.providerId, "failed", origin);
    return { location: withError(returnPathOf(flow), "sso-failed") };
  }

  /** Every failed sign-in looks the same to the browser; the audit entry says why. */
  #signInFailed(failure: FlowFailure, origin: AuditOrigin): SsoOutcome {
    this.#d.attempts.failedAtAddress(origin);
    this.#d.audit.record({
      type: "sign-in.failed",
      details: {
        method: "sso",
        ...(failure.providerId === null ? {} : { providerId: failure.providerId }),
        reason: failure.reason,
      },
      actor: { kind: "anonymous" },
      targetMemberId: failure.memberId ?? null,
      outcome: "failed",
      origin,
    });
    return { location: withError(SIGN_IN_PAGE, "sign-in-failed") };
  }

  #confirmFailed(
    flow: SsoFlow,
    provider: SsoProvider,
    error: "sso-failed" | "not-linked",
    origin: AuditOrigin,
  ): SsoOutcome {
    this.#recordConfirmation(flow, provider.id, "failed", origin);
    return { location: withError(returnPathOf(flow), error) };
  }

  #recordConfirmation(
    flow: SsoFlow,
    providerId: string | null,
    outcome: "succeeded" | "failed",
    origin: AuditOrigin,
  ): void {
    if (flow.memberId === null) return;
    this.#d.audit.record({
      type: "sign-in.confirmed",
      details: { method: "sso", ...(providerId === null ? {} : { providerId }) },
      actor: { kind: "member", memberId: flow.memberId },
      targetMemberId: flow.memberId,
      outcome,
      origin,
    });
  }
}

/**
 * Keeps the answer a provider posts to the callback from its own site (`response_mode=form_post`,
 * docs/accounts-and-access/decisions/0030-apple-sign-in.md) with the open flow whose state it names,
 * and answers a one-time reference for the browser to bring it to {@link CompleteSsoFlow} with. It
 * reads no cookie, so a post from another site can't act as anyone: the answer counts only on the
 * browser that holds the flow's cookie, as any callback does, and only once.
 */
export class ReceiveSsoFormPost {
  readonly #flows: SsoFlowRepository;
  readonly #verifiers: SecretSealer;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly flows: SsoFlowRepository;
    /** Seals the answer, for the flow's id, as the flow's PKCE code verifier is. */
    readonly verifiers: SecretSealer;
    readonly clock: Clock;
  }) {
    this.#flows = dependencies.flows;
    this.#verifiers = dependencies.verifiers;
    this.#clock = dependencies.clock;
  }

  /** The reference, or null when no open flow of the provider has the state, or it has an answer. */
  execute(familyId: string, providerId: string, answer: SsoPostedAnswer): string | null {
    if (answer.state === undefined) return null;
    const now = this.#clock.now();
    const flow = this.#flows.findAwaitingPost(familyId, providerId, answer.state, now);
    if (flow === undefined) return null;
    const reference = randomToken();
    const kept = this.#flows.keepPosted(
      familyId,
      flow.id,
      {
        callbackSealed: this.#verifiers.seal(
          Buffer.from(JSON.stringify(postedFieldsOf(answer)), "utf8"),
          postedContextOf(flow.id),
        ),
        referenceHash: postedReferenceHashOf(reference),
      },
      now,
    );
    return kept ? reference : null;
  }
}

/** Sweeps the flows used or expired; the server runs it every hour. */
export class RemoveEndedSsoFlows {
  readonly #flows: SsoFlowRepository;
  readonly #clock: Clock;

  constructor(dependencies: { readonly flows: SsoFlowRepository; readonly clock: Clock }) {
    this.#flows = dependencies.flows;
    this.#clock = dependencies.clock;
  }

  /** Answers how many flows it removed. */
  execute(familyId: string): number {
    return this.#flows.removeEnded(familyId, this.#clock.now());
  }
}

function newLink(member: Member, provider: SsoProvider, identity: SsoIdentity, now: Date): SsoLink {
  return {
    id: randomUUID(),
    familyId: member.familyId,
    memberId: member.id,
    providerId: provider.id,
    issuer: identity.issuer,
    subject: identity.subject,
    ...linkEmailOf(identity),
    createdAt: now,
    lastUsedAt: null,
  };
}

/** Back to /join, with why the join failed. */
function joinFailed(error: string): SsoOutcome {
  return { location: withError(JOIN_PAGE, error) };
}

/** Where the flow goes back to: its page, checked again, or home. */
function returnPathOf(flow: SsoFlow): string {
  return flow.returnTo !== null && isInstancePath(flow.returnTo) ? flow.returnTo : HOME_PAGE;
}

/** 32 random bytes as base64url: a state, a nonce or a PKCE code verifier (43 characters). */
function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

function definedOf(query: SsoCallbackQuery | SsoPostedAnswer): Record<string, string> {
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] => entry[0] !== "posted" && entry[1] !== undefined,
    ),
  );
}

/** A posted answer is sealed apart from the flow's code verifier, though for the same flow. */
function postedContextOf(flowId: string): string {
  return `${flowId}/posted`;
}

function postedReferenceHashOf(reference: string): Buffer {
  return createHash("sha256").update(reference, "utf8").digest();
}

/** Only the answer's own fields, each a string. */
function postedFieldsOf(answer: SsoPostedAnswer): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const name of postedAnswerFields) {
    const value = answer[name];
    if (value !== undefined) fields[name] = value;
  }
  return fields;
}

/** The answer kept with the flow, or null when it isn't one. */
function postedAnswerOf(sealedJson: Buffer): SsoPostedAnswer | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sealedJson.toString("utf8"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const answer: Record<string, string> = {};
  for (const name of postedAnswerFields) {
    const value: unknown = Object.getOwnPropertyDescriptor(parsed, name)?.value;
    if (typeof value === "string") answer[name] = value;
  }
  return answer;
}
