import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SsoLink, SsoLinkEmail, SsoLinkView } from "../../domain/sso.ts";
import { SsoIdentityTaken, type SsoLinkRepository } from "../../ports/sso-repository.ts";
import { ssoLinks, ssoProviders } from "./schema.ts";

export class SqliteSsoLinkRepository implements SsoLinkRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  findByIdentity(issuer: string, subject: string): SsoLink | undefined {
    return this.#db
      .select()
      .from(ssoLinks)
      .where(and(eq(ssoLinks.issuer, issuer), eq(ssoLinks.subject, subject)))
      .get();
  }

  findForMember(familyId: string, memberId: string, linkId: string): SsoLink | undefined {
    return this.#db
      .select()
      .from(ssoLinks)
      .where(
        and(
          eq(ssoLinks.familyId, familyId),
          eq(ssoLinks.memberId, memberId),
          eq(ssoLinks.id, linkId),
        ),
      )
      .get();
  }

  listForMember(familyId: string, memberId: string): SsoLinkView[] {
    return this.#db
      .select({
        link: ssoLinks,
        providerKind: ssoProviders.kind,
        providerName: ssoProviders.name,
        providerEnabled: ssoProviders.enabled,
      })
      .from(ssoLinks)
      .innerJoin(ssoProviders, eq(ssoProviders.id, ssoLinks.providerId))
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.memberId, memberId)))
      .orderBy(asc(ssoLinks.createdAt), asc(ssoLinks.id))
      .all();
  }

  countForMember(familyId: string, memberId: string): number {
    const row = this.#db
      .select({ n: count() })
      .from(ssoLinks)
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.memberId, memberId)))
      .get();
    return row?.n ?? 0;
  }

  countForProvider(familyId: string, providerId: string): number {
    const row = this.#db
      .select({ n: count() })
      .from(ssoLinks)
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.providerId, providerId)))
      .get();
    return row?.n ?? 0;
  }

  add(link: SsoLink): void {
    try {
      this.#db.insert(ssoLinks).values(link).run();
    } catch (error) {
      if (isIdentityViolation(error)) throw new SsoIdentityTaken();
      throw error;
    }
  }

  markUsed(familyId: string, linkId: string, usedAt: Date, email: SsoLinkEmail): void {
    this.#db
      .update(ssoLinks)
      .set({ lastUsedAt: usedAt, email: email.email, emailVerified: email.emailVerified })
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.id, linkId)))
      .run();
  }

  remove(familyId: string, linkId: string): void {
    this.#db
      .delete(ssoLinks)
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.id, linkId)))
      .run();
  }

  removeAllForMember(familyId: string, memberId: string): number {
    return this.#db
      .delete(ssoLinks)
      .where(and(eq(ssoLinks.familyId, familyId), eq(ssoLinks.memberId, memberId)))
      .run().changes;
  }
}

function isIdentityViolation(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "SQLITE_CONSTRAINT_UNIQUE" &&
    error.message.includes("sso_links.issuer")
  );
}
