import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { AppleKey, SsoProvider } from "../../domain/sso.ts";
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
      .all()
      .map(providerOf);
  }

  findById(familyId: string, providerId: string): SsoProvider | undefined {
    const row = this.#db
      .select()
      .from(ssoProviders)
      .where(and(eq(ssoProviders.familyId, familyId), eq(ssoProviders.id, providerId)))
      .get();
    return row === undefined ? undefined : providerOf(row);
  }

  idExists(providerId: string): boolean {
    const row = this.#db
      .select({ id: ssoProviders.id })
      .from(ssoProviders)
      .where(eq(ssoProviders.id, providerId))
      .get();
    return row !== undefined;
  }

  add(provider: SsoProvider): void {
    const { appleKey, ...columns } = provider;
    this.#db
      .insert(ssoProviders)
      .values({ ...columns, ...appleKeyColumns(appleKey) })
      .run();
  }

  update(familyId: string, providerId: string, update: SsoProviderUpdate): void {
    const { appleKey, ...columns } = update;
    this.#db
      .update(ssoProviders)
      .set({ ...columns, ...(appleKey === undefined ? {} : appleKeyColumns(appleKey)) })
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

function providerOf(row: typeof ssoProviders.$inferSelect): SsoProvider {
  const { appleTeamId, appleKeyId, ...provider } = row;
  return {
    ...provider,
    appleKey:
      appleTeamId === null || appleKeyId === null
        ? null
        : { teamId: appleTeamId, keyId: appleKeyId },
  };
}

function appleKeyColumns(appleKey: AppleKey | null) {
  return { appleTeamId: appleKey?.teamId ?? null, appleKeyId: appleKey?.keyId ?? null };
}
