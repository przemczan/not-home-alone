import { randomUUID } from "node:crypto";
import type {
  AiProvider,
  AiProviderAdminReason,
  AiProviderChange,
  AiProviderConnection,
  AiProviderKind,
  AiProviderModule,
} from "@nothomealone/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { aiProvider } from "../database/schema.ts";
import { SealedBox } from "../sealed-box.ts";
import type { RequestForm } from "./request-form.ts";

/** Where calls go and with what key: opened for a call, never answered by a route. */
export interface ProviderConnection {
  readonly kind: AiProviderKind;
  /** Null for Claude, whose address is fixed. */
  readonly address: string | null;
  readonly homeNetwork: boolean;
  /** Null for none. */
  readonly key: string | null;
}

/** The saved provider as a call needs it. */
export interface SavedProvider {
  /** Null when the saved key no longer opens under this instance's secret key. */
  readonly connection: ProviderConnection | null;
  readonly model: string;
  /** Null until a test passed. */
  readonly requestForm: RequestForm | null;
  /** Which connection it is, to report a call's outcome only on the one it used. */
  readonly version: string;
}

export interface AiProviderSettingsDependencies {
  readonly db: Db;
  /** The instance's family, whose provider this is and whose id the key is sealed to. */
  readonly familyId: string;
  readonly clock: Clock;
  /** The instance's secret key, which seals the provider's key. */
  readonly secretKey: Uint8Array;
}

/** What saving did: the provider as it is now, or `not-tested`, when nothing was saved. */
export type SaveResult =
  | { readonly saved: true; readonly provider: AiProvider; readonly keyChanged: boolean }
  | { readonly saved: false };

/**
 * The family's AI provider (docs/integrations/ai-provider.md#connecting-one), read from the
 * database on every call so a change applies at once. The key is stored only sealed.
 */
export class AiProviderSettings {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;
  readonly #keys: SealedBox;

  constructor(dependencies: AiProviderSettingsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
    this.#keys = new SealedBox(dependencies.secretKey, "ai-provider-key");
  }

  /** The provider as admins see it, or null when none is connected. */
  current(): AiProvider | null {
    const row = this.#row();
    if (row === undefined) return null;
    const { needsAdminReason: reason, needsAdminSince: since } = row;
    return {
      kind: row.kind,
      address: row.address,
      homeNetwork: row.homeNetwork,
      keySet: row.sealedKey !== null,
      model: row.model,
      on: row.on,
      modules: modulesOf(row),
      childrenMayUse: row.childrenMayUse,
      tested: row.requestForm !== null,
      needsAdmin: reason === null || since === null ? null : { reason, since: since.toISOString() },
    };
  }

  /** The provider with its key opened, or null when none is connected. */
  saved(): SavedProvider | null {
    const row = this.#row();
    if (row === undefined) return null;
    const { kind, address, homeNetwork, model, requestForm, connectionVersion: version } = row;
    const key = this.#openedKey(row.sealedKey);
    return {
      connection: key === undefined ? null : { kind, address, homeNetwork, key },
      model,
      requestForm,
      version,
    };
  }

  /**
   * The connection an admin is trying, saved or not: a key left out is the saved one, only when it
   * was saved for the same kind and address. Null when that one no longer opens.
   */
  tried(connection: AiProviderConnection): ProviderConnection | null {
    const { kind, address, homeNetwork } = connection;
    const row = this.#row();
    const key =
      connection.key === undefined && row !== undefined && isSameService(row, connection)
        ? this.#openedKey(row.sealedKey)
        : (connection.key ?? null);
    return key === undefined ? null : { kind, address, homeNetwork, key };
  }

  /**
   * Saves the provider. `testedForm` is the form a passed test of this very connection found, if
   * one did; without it, a changed connection can't be on.
   */
  save(
    change: AiProviderChange,
    testedForm: RequestForm | undefined,
    byMemberId: string,
  ): SaveResult {
    const row = this.#row();
    const keepsKey = change.key === undefined && row !== undefined && isSameService(row, change);
    const savedKey = row === undefined ? null : this.#openedKey(row.sealedKey);
    const newKey = change.key ?? null;
    const isUnchanged =
      row !== undefined &&
      isSameService(row, change) &&
      row.homeNetwork === change.homeNetwork &&
      row.model === change.model &&
      (keepsKey || savedKey === newKey);
    const requestForm = testedForm ?? (isUnchanged ? row.requestForm : null);
    if (change.on && requestForm === null) return { saved: false };

    const values = {
      connectionVersion: isUnchanged ? row.connectionVersion : randomUUID(),
      kind: change.kind,
      address: change.address,
      homeNetwork: change.homeNetwork,
      sealedKey: keepsKey
        ? row.sealedKey
        : newKey === null
          ? null
          : this.#keys.seal(Buffer.from(newKey, "utf8"), this.#familyId),
      model: change.model,
      requestForm,
      on: change.on,
      calendar: change.modules.includes("calendar"),
      shoppingList: change.modules.includes("shopping-list"),
      tasks: change.modules.includes("tasks"),
      childrenMayUse: change.childrenMayUse,
      needsAdminReason: isUnchanged ? row.needsAdminReason : null,
      needsAdminSince: isUnchanged ? row.needsAdminSince : null,
      changedAt: this.#clock.now(),
      changedByMemberId: byMemberId,
    };
    this.#db
      .insert(aiProvider)
      .values({ familyId: this.#familyId, ...values })
      .onConflictDoUpdate({ target: aiProvider.familyId, set: values })
      .run();
    const provider = this.current();
    if (provider === null) throw new Error("The AI provider just saved isn't there");
    return {
      saved: true,
      provider,
      keyChanged: !keepsKey && newKey !== null && savedKey !== newKey,
    };
  }

  /** Forgets the provider and its key. */
  remove(): void {
    this.#db.delete(aiProvider).where(eq(aiProvider.familyId, this.#familyId)).run();
  }

  /** A call of the connection worked; a test's also gives the form it found. */
  worked(version: string, testedForm?: RequestForm): void {
    this.#db
      .update(aiProvider)
      .set({
        needsAdminReason: null,
        needsAdminSince: null,
        ...(testedForm === undefined ? {} : { requestForm: testedForm }),
      })
      .where(this.#isConnection(version))
      .run();
  }

  /**
   * Calls of the connection fail until an admin does something. True for the first since a call
   * last worked, which admins are alerted of.
   */
  needsAdmin(version: string, reason: AiProviderAdminReason): boolean {
    const { changes } = this.#db
      .update(aiProvider)
      .set({ needsAdminReason: reason, needsAdminSince: this.#clock.now() })
      .where(and(this.#isConnection(version), isNull(aiProvider.needsAdminSince)))
      .run();
    return changes === 1;
  }

  #isConnection(version: string) {
    return and(eq(aiProvider.familyId, this.#familyId), eq(aiProvider.connectionVersion, version));
  }

  /** Null for no key, undefined for one that no longer opens. */
  #openedKey(sealed: Buffer | null): string | null | undefined {
    if (sealed === null) return null;
    return this.#keys.open(sealed, this.#familyId)?.toString("utf8");
  }

  #row() {
    return this.#db.select().from(aiProvider).where(eq(aiProvider.familyId, this.#familyId)).get();
  }
}

interface Service {
  readonly kind: AiProviderKind;
  readonly address: string | null;
}

/** Whether both are one service, so a key saved for the one may go to the other. */
function isSameService(one: Service, other: Service): boolean {
  return one.kind === other.kind && one.address === other.address;
}

function modulesOf(row: {
  readonly calendar: boolean;
  readonly shoppingList: boolean;
  readonly tasks: boolean;
}): AiProviderModule[] {
  return [
    ...(row.calendar ? (["calendar"] as const) : []),
    ...(row.shoppingList ? (["shopping-list"] as const) : []),
    ...(row.tasks ? (["tasks"] as const) : []),
  ];
}
