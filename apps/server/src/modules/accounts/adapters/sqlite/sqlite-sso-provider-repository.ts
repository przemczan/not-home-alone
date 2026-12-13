import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SsoProvider } from "../../domain/sso.ts";
import type { SsoProviderRepository, SsoProviderUpdate } from "../../ports/sso-repository.ts";
import { ssoProviders } from "./schema.ts";

export class SqliteSsoProviderRepository implements SsoProviderRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): SsoProvider[] {
    return this.#db
      .select()
      .from(ssoProviders)
      .where(eq(ssoProviders.familyId, familyId))
      .orderBy(asc(ssoProviders.createdAt), asc(ssoProviders.id))
      .all();
  }

  findById(familyId: string, providerId: string): SsoProvider | undefined {
    return this.#db
      .select()
      .from(ssoProviders)
      .where(and(eq(ssoProviders.familyId, familyId), eq(ssoProviders.id, providerId)))
      .get();
  }

  idExists(providerId: string): boolean {
    const row = this.#db
      .select({ id: ssoProviders.id })
      .from(ssoProviders)
      .where(eq(ssoProviders.id, providerId))
      .get();
    return row !== undefined;
  }

  findByIssuer(familyId: string, issuer: string): SsoProvider | undefined {
    return this.#db
      .select()
      .from(ssoProviders)
      .where(and(eq(ssoProviders.familyId, familyId), eq(ssoProviders.issuer, issuer)))
      .get();
  }

  add(provider: SsoProvider): void {
    this.#db.insert(ssoProviders).values(provider).run();
  }

  update(familyId: string, providerId: string, update: SsoProviderUpdate): void {
    this.#db
      .update(ssoProviders)
      .set(update)
      .where(and(eq(ssoProviders.familyId, familyId), eq(ssoProviders.id, providerId)))
      .run();
  }

  remove(familyId: string, providerId: string): void {
    this.#db
      .delete(ssoProviders)
      .where(and(eq(ssoProviders.familyId, familyId), eq(ssoProviders.id, providerId)))
      .run();
  }
}
