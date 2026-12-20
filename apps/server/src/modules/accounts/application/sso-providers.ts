import { randomUUID } from "node:crypto";
import {
  SsoClientIdLocked,
  SsoIssuerLocked,
  SsoProviderInUse,
  SsoProviderInvalid,
  SsoProviderNotFound,
  SsoTeamIdLocked,
} from "../domain/errors.ts";
import { appleKeyOfChange, appleKeyOfNewProvider } from "../domain/sso-apple.ts";
import {
  googleAccountSignInProvider,
  isIssuerGiven,
  isSubjectScopedToClient,
  issuerOfChange,
  issuerOfNewProvider,
  issuerRefusal,
  issuersOverlap,
  maySetUpSso,
  ssoRedirectUri,
  type AppleKey,
  type MicrosoftAccounts,
  type SsoProvider,
  type SsoProviderKind,
} from "../domain/sso.ts";
import type { AuditOrigin, AuditRecorder, SsoProviderField } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { SecretSealer } from "../ports/second-factor-crypto.ts";
import type { SsoEndpoint, SsoProtocol } from "../ports/sso-protocol.ts";
import type {
  SsoLinkRepository,
  SsoProviderRepository,
  SsoProviderUpdate,
} from "../ports/sso-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";

/** A provider as Settings › Sign-in shows it: never its client secret. */
export interface SsoProviderView {
  readonly provider: SsoProvider;
  readonly linkCount: number;
  readonly redirectUri: string;
}

export interface SsoProviderSettings {
  readonly providers: readonly SsoProviderView[];
  /** A fresh id for the next provider, so its redirect URI is known before it is saved. */
  readonly newProviderId: string;
  readonly newRedirectUri: string;
}

export interface NewSsoProvider {
  readonly id: string;
  readonly kind: SsoProviderKind;
  readonly name: string;
  /** A generic OIDC provider's; the other kinds' are fixed or follow their Microsoft accounts. */
  readonly issuer?: string;
  /** A Microsoft provider's; personal accounts when left out. */
  readonly microsoftAccounts?: MicrosoftAccounts;
  /** An Apple provider's; its key's private key is the client secret. */
  readonly appleKey?: AppleKey;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly enabled: boolean;
}

export interface SsoProviderChange {
  readonly name: string;
  readonly clientId: string;
  readonly enabled: boolean;
  readonly issuer?: string | undefined;
  readonly microsoftAccounts?: MicrosoftAccounts | undefined;
  readonly appleKey?: AppleKey | undefined;
  readonly clientSecret?: string | undefined;
}

/** What the SSO use cases share: the providers, sealed secrets, discovery and the redirect URI. */
export class SsoProviders {
  readonly #providers: SsoProviderRepository;
  readonly #secrets: SecretSealer;
  readonly #origin: string;

  constructor(dependencies: {
    readonly providers: SsoProviderRepository;
    /** Seals client secrets, for the provider's id. */
    readonly secrets: SecretSealer;
    /** Where members reach the instance, which redirect URIs start with. */
    readonly origin: string;
  }) {
    this.#providers = dependencies.providers;
    this.#secrets = dependencies.secrets;
    this.#origin = dependencies.origin;
  }

  redirectUriOf(providerId: string): string {
    return ssoRedirectUri(this.#origin, providerId);
  }

  sealSecret(providerId: string, clientSecret: string): Buffer {
    return this.#secrets.seal(Buffer.from(clientSecret, "utf8"), providerId);
  }

  /** The family's provider, if enabled; `SsoProviderNotFound` otherwise. */
  enabled(familyId: string, providerId: string): SsoProvider {
    const provider = this.#providers.findById(familyId, providerId);
    if (provider === undefined || !provider.enabled) throw new SsoProviderNotFound();
    return provider;
  }

  /** What the protocol needs of the provider; null when its secret no longer opens. */
  endpointOf(provider: SsoProvider): SsoEndpoint | null {
    const secret = this.#secrets.open(provider.clientSecretSealed, provider.id);
    if (secret === null) return null;
    return {
      kind: provider.kind,
      issuer: provider.issuer,
      clientId: provider.clientId,
      clientSecret: secret.toString("utf8"),
      appleKey: provider.appleKey,
    };
  }
}

interface ProviderSettingsDependencies {
  readonly providers: SsoProviderRepository;
  readonly links: SsoLinkRepository;
  readonly ssoProviders: SsoProviders;
  readonly protocol: SsoProtocol;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly audit: AuditRecorder;
  /** Whether a loopback `http://` issuer is allowed: outside production only. */
  readonly allowLoopbackIssuer: boolean;
}

/**
 * An admin's SSO providers in Settings › Sign-in (docs/accounts-and-access/decisions/0002-sso-providers.md):
 * listing, adding, changing and removing them. A client secret is write-only, sealed with the
 * instance's secret key. While sign-ins are linked to a provider, it can't be removed, its issuer
 * can't change, nor its client ID when its subjects are scoped to it (0029); it can always be
 * disabled.
 */
export class SsoProviderSettingsService {
  readonly #providers: SsoProviderRepository;
  readonly #links: SsoLinkRepository;
  readonly #ssoProviders: SsoProviders;
  readonly #protocol: SsoProtocol;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #allowLoopbackIssuer: boolean;

  constructor(dependencies: ProviderSettingsDependencies) {
    this.#providers = dependencies.providers;
    this.#links = dependencies.links;
    this.#ssoProviders = dependencies.ssoProviders;
    this.#protocol = dependencies.protocol;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#allowLoopbackIssuer = dependencies.allowLoopbackIssuer;
  }

  settings(actor: Actor): SsoProviderSettings {
    assertAllowed(actor, maySetUpSso);
    const newProviderId = randomUUID();
    return {
      providers: this.#providers.list(actor.familyId).map((provider) => this.#viewOf(provider)),
      newProviderId,
      newRedirectUri: this.#ssoProviders.redirectUriOf(newProviderId),
    };
  }

  /**
   * Throws `SsoProviderInvalid` for an id used already, an issuer refused or one the family has
   * already, and `SsoDiscoveryFailedError` when a generic issuer's discovery fails.
   */
  async add(actor: Actor, details: NewSsoProvider, origin: AuditOrigin): Promise<SsoProviderView> {
    assertAllowed(actor, maySetUpSso);
    assertRecentSignIn(actor, this.#clock.now());
    if (this.#providers.idExists(details.id)) {
      throw new SsoProviderInvalid("The provider's id is used already. Reload and try again.");
    }
    const issuer = issuerOfNewProvider(details.kind, details);
    if (issuer === undefined) throw new SsoProviderInvalid("A generic provider needs an issuer.");
    const apple = appleKeyOfNewProvider(details.kind, details);
    if ("refusal" in apple) throw new SsoProviderInvalid(apple.refusal);
    this.#assertIssuerFree(actor.familyId, issuer, null);
    if (isIssuerGiven(details.kind)) await this.#discover(issuer);

    return this.#transactions.run(() => {
      this.#assertIssuerFree(actor.familyId, issuer, null);
      const now = this.#clock.now();
      const provider: SsoProvider = {
        id: details.id,
        familyId: actor.familyId,
        kind: details.kind,
        name: details.name.trim(),
        issuer,
        clientId: details.clientId.trim(),
        clientSecretSealed: this.#ssoProviders.sealSecret(details.id, details.clientSecret),
        appleKey: apple.appleKey,
        enabled: details.enabled,
        createdAt: now,
        updatedAt: now,
      };
      this.#providers.add(provider);
      this.#record(actor, provider, origin, { type: "sso-provider.added" });
      return this.#viewOf(provider);
    });
  }

  /**
   * Throws `SsoProviderNotFound`, `SsoIssuerLocked` for a new issuer while sign-ins are linked,
   * `SsoClientIdLocked` for a new client ID while they are and its subjects are scoped to it,
   * `SsoTeamIdLocked` for an Apple provider's new Team ID while they are, `SsoProviderInvalid` and
   * `SsoDiscoveryFailedError` as {@link add} does.
   */
  async change(
    actor: Actor,
    providerId: string,
    change: SsoProviderChange,
    origin: AuditOrigin,
  ): Promise<SsoProviderView> {
    assertAllowed(actor, maySetUpSso);
    assertRecentSignIn(actor, this.#clock.now());
    const current = this.#find(actor.familyId, providerId);
    const newIssuer = this.#newIssuerOf(current, change);
    // Refused before any discovery; checked again with the provider as the transaction reads it.
    this.#appleKeyOf(current, change);
    if (newIssuer !== null) {
      this.#assertIssuerUnlocked(current);
      this.#assertIssuerFree(actor.familyId, newIssuer, current.id);
      if (isIssuerGiven(current.kind)) await this.#discover(newIssuer);
    }

    return this.#transactions.run(() => {
      const provider = this.#find(actor.familyId, providerId);
      const update: { -readonly [Key in keyof SsoProviderUpdate]: SsoProviderUpdate[Key] } = {
        updatedAt: this.#clock.now(),
      };
      const fields = new Set<SsoProviderField>();
      const apple = this.#appleKeyOf(provider, change);
      const name = change.name.trim();
      const clientId = change.clientId.trim();
      if (name !== provider.name) {
        update.name = name;
        fields.add("name");
      }
      if (newIssuer !== null && newIssuer !== provider.issuer) {
        this.#assertIssuerUnlocked(provider);
        this.#assertIssuerFree(actor.familyId, newIssuer, provider.id);
        update.issuer = newIssuer;
        fields.add("issuer");
      }
      if (clientId !== provider.clientId) {
        this.#assertClientIdUnlocked(provider);
        update.clientId = clientId;
        fields.add("clientId");
      }
      // The audit names a team as the client it identifies and a key as the secret it signs, as
      // installed apps read only the fields they know.
      if (apple.teamIdChanged) {
        if (this.#hasLinks(provider)) throw new SsoTeamIdLocked();
        fields.add("clientId");
      }
      if (apple.keyIdChanged) fields.add("clientSecret");
      if (apple.teamIdChanged || apple.keyIdChanged) update.appleKey = apple.appleKey;
      if (change.clientSecret !== undefined) {
        update.clientSecretSealed = this.#ssoProviders.sealSecret(provider.id, change.clientSecret);
        fields.add("clientSecret");
      }
      if (change.enabled !== provider.enabled) {
        update.enabled = change.enabled;
        fields.add("enabled");
      }
      if (fields.size === 0) return this.#viewOf(provider);
      this.#providers.update(actor.familyId, provider.id, update);
      const changed = this.#find(actor.familyId, provider.id);
      this.#record(actor, changed, origin, { type: "sso-provider.changed", fields: [...fields] });
      return this.#viewOf(changed);
    });
  }

  /** Throws `SsoProviderNotFound`, and `SsoProviderInUse` while sign-ins are linked to it. */
  remove(actor: Actor, providerId: string, origin: AuditOrigin): void {
    assertAllowed(actor, maySetUpSso);
    assertRecentSignIn(actor, this.#clock.now());
    this.#transactions.run(() => {
      const provider = this.#find(actor.familyId, providerId);
      if (this.#links.countForProvider(actor.familyId, provider.id) > 0) {
        throw new SsoProviderInUse();
      }
      // Its flows waiting for a callback go with it.
      this.#providers.remove(actor.familyId, provider.id);
      this.#record(actor, provider, origin, { type: "sso-provider.removed" });
    });
  }

  #find(familyId: string, providerId: string): SsoProvider {
    const provider = this.#providers.findById(familyId, providerId);
    if (provider === undefined) throw new SsoProviderNotFound();
    return provider;
  }

  /** The issuer the change gives the provider, or null when it keeps its own. */
  #newIssuerOf(provider: SsoProvider, change: SsoProviderChange): string | null {
    const changed = issuerOfChange(provider, change);
    if ("refusal" in changed) throw new SsoProviderInvalid(changed.refusal);
    return changed.issuer === provider.issuer ? null : changed.issuer;
  }

  /** What the change does to the provider's team and key; `SsoProviderInvalid` when refused. */
  #appleKeyOf(provider: SsoProvider, change: SsoProviderChange) {
    const apple = appleKeyOfChange(provider, change);
    if ("refusal" in apple) throw new SsoProviderInvalid(apple.refusal);
    return apple;
  }

  #assertIssuerUnlocked(provider: SsoProvider): void {
    if (this.#hasLinks(provider)) throw new SsoIssuerLocked();
  }

  #assertClientIdUnlocked(provider: SsoProvider): void {
    if (isSubjectScopedToClient(provider.kind) && this.#hasLinks(provider)) {
      throw new SsoClientIdLocked();
    }
  }

  #hasLinks(provider: SsoProvider): boolean {
    return this.#links.countForProvider(provider.familyId, provider.id) > 0;
  }

  #assertIssuerFree(familyId: string, issuer: string, exceptProviderId: string | null): void {
    const refusal = issuerRefusal(issuer, { allowLoopbackHttp: this.#allowLoopbackIssuer });
    if (refusal !== null) throw new SsoProviderInvalid(refusal);
    const other = this.#providers
      .list(familyId)
      .find((each) => each.id !== exceptProviderId && issuersOverlap(each.issuer, issuer));
    if (other === undefined) return;
    if (other.issuer === issuer) {
      throw new SsoProviderInvalid(`The provider “${other.name}” has this issuer already.`);
    }
    throw new SsoProviderInvalid(
      `The provider “${other.name}” lets some of the same Microsoft accounts sign in already.`,
    );
  }

  async #discover(issuer: string): Promise<void> {
    await this.#protocol.discover(issuer);
  }

  #viewOf(provider: SsoProvider): SsoProviderView {
    return {
      provider,
      linkCount: this.#links.countForProvider(provider.familyId, provider.id),
      redirectUri: this.#ssoProviders.redirectUriOf(provider.id),
    };
  }

  #record(
    actor: Actor,
    provider: SsoProvider,
    origin: AuditOrigin,
    event:
      | { readonly type: "sso-provider.added" | "sso-provider.removed" }
      | { readonly type: "sso-provider.changed"; readonly fields: SsoProviderField[] },
  ): void {
    const details = { providerId: provider.id, kind: provider.kind, name: provider.name };
    this.#audit.record({
      ...(event.type === "sso-provider.changed"
        ? { type: event.type, details: { ...details, fields: event.fields } }
        : { type: event.type, details }),
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: null,
      outcome: "succeeded",
      origin,
    });
  }
}

/** What the sign-in and join pages, and the native app, offer to anyone. */
export interface EnabledSsoProviders {
  readonly providers: SsoProvider[];
  /** Whether the native app may sign in with a phone Google account. */
  readonly googleAccountSignIn: boolean;
}

/** The enabled providers, which the sign-in and join pages offer to anyone. */
export class ListEnabledSsoProviders {
  readonly #providers: SsoProviderRepository;
  readonly #googleServerClientId: string;

  constructor(dependencies: {
    readonly providers: SsoProviderRepository;
    /** The publisher's Google Web client; empty while phone Google account sign-in is off. */
    readonly googleServerClientId: string;
  }) {
    this.#providers = dependencies.providers;
    this.#googleServerClientId = dependencies.googleServerClientId;
  }

  execute(familyId: string): EnabledSsoProviders {
    const providers = this.#providers.list(familyId).filter((provider) => provider.enabled);
    return {
      providers,
      googleAccountSignIn:
        googleAccountSignInProvider(providers, this.#googleServerClientId) !== null,
    };
  }
}
