import type { SsoFlow, SsoLink, SsoLinkEmail, SsoLinkView, SsoProvider } from "../domain/sso.ts";

/** The settings of a provider a change writes; each one left out stays. */
export type SsoProviderUpdate = Partial<
  Pick<SsoProvider, "name" | "issuer" | "clientId" | "clientSecretSealed" | "appleKey" | "enabled">
> & { readonly updatedAt: Date };

/** The family's SSO providers; every call names the family it reads or changes. */
export interface SsoProviderRepository {
  /** Oldest first. */
  list(familyId: string): SsoProvider[];
  findById(familyId: string, providerId: string): SsoProvider | undefined;
  /** Whether any provider of the instance has the id, whichever family it is of. */
  idExists(providerId: string): boolean;
  add(provider: SsoProvider): void;
  update(familyId: string, providerId: string, update: SsoProviderUpdate): void;
  remove(familyId: string, providerId: string): void;
}

/** The members' SSO sign-ins. */
export interface SsoLinkRepository {
  /** The link of the provider's identity, whoever's it is; only (issuer, subject) match. */
  findByIdentity(issuer: string, subject: string): SsoLink | undefined;
  findForMember(familyId: string, memberId: string, linkId: string): SsoLink | undefined;
  /** The member's links with their providers, oldest first. */
  listForMember(familyId: string, memberId: string): SsoLinkView[];
  /** How many links the member has, those to a disabled provider too. */
  countForMember(familyId: string, memberId: string): number;
  /** How many links the provider has. */
  countForProvider(familyId: string, providerId: string): number;
  /** Throws {@link SsoIdentityTaken} when the identity is linked already. */
  add(link: SsoLink): void;
  /** Marks the link signed in with at `usedAt`, with the email the provider showed this time. */
  markUsed(familyId: string, linkId: string, usedAt: Date, email: SsoLinkEmail): void;
  remove(familyId: string, linkId: string): void;
  /** Removes every link of the member's; answers how many. */
  removeAllForMember(familyId: string, memberId: string): number;
}

/** The identity is linked to a member already: (issuer, subject) is unique on the instance. */
export class SsoIdentityTaken extends Error {
  override readonly name = "SsoIdentityTaken";
}

/** The flows waiting for their callback. */
export interface SsoFlowRepository {
  add(flow: SsoFlow): void;
  findByTokenHash(familyId: string, flowTokenHash: Buffer): SsoFlow | undefined;
  /**
   * The provider's flow with the state, if it is unused, unexpired at `now` and has no posted answer
   * yet: the one a provider's posted answer is for.
   */
  findAwaitingPost(
    familyId: string,
    providerId: string,
    state: string,
    now: Date,
  ): SsoFlow | undefined;
  /**
   * Keeps the provider's posted answer with the flow, if it is still unused, unexpired at `now` and
   * has none yet; false when it isn't, as when another post came first.
   */
  keepPosted(
    familyId: string,
    flowId: string,
    posted: { readonly callbackSealed: Buffer; readonly referenceHash: Buffer },
    now: Date,
  ): boolean;
  /**
   * Marks the flow used if it is unused and unexpired at `now`; false when it isn't, as when
   * another request used it first.
   */
  use(familyId: string, flowId: string, now: Date): boolean;
  /** Removes the member's flows, linking a provider or confirming a sign-in. */
  removeAllForMember(familyId: string, memberId: string): void;
  /** Removes the flows used or expired by `now`; answers how many. */
  removeEnded(familyId: string, now: Date): number;
}
