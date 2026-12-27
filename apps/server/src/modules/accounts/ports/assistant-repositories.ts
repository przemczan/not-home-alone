import type { AssistantSettings } from "../domain/assistant-settings.ts";
import type {
  AssistantClient,
  AssistantCode,
  AssistantToken,
  AssistantTokenKind,
} from "../domain/assistant-sign-in.ts";

export interface AssistantClientRepository {
  /** Adds the app, or gives a known one its name and ways back of now. */
  save(client: AssistantClient): void;
  find(familyId: string, clientId: string): AssistantClient | undefined;
  updateLastUsed(familyId: string, clientId: string, lastUsedAt: Date): void;
  /**
   * Removes the apps never used and saved by `unusedBefore`, and those last used by `leftBefore`
   * with no connection left; answers how many.
   */
  removeStale(
    familyId: string,
    before: { readonly unusedBefore: Date; readonly leftBefore: Date },
  ): number;
}

export interface AssistantCodeRepository {
  add(code: AssistantCode): void;
  findByCodeHash(familyId: string, codeHash: Uint8Array): AssistantCode | undefined;
  /**
   * Marks the code used, only if it is unused and unexpired at `now`; answers whether it was, so
   * two uses of one code can't both pass.
   */
  use(familyId: string, codeId: string, now: Date): boolean;
  /** Names the connection the code's use made, so a second use can end it. */
  setConnection(familyId: string, codeId: string, connectionId: string): void;
  /** Removes the codes not used yet: one member's, or everyone's when left out. */
  removeUnused(familyId: string, memberId?: string): void;
  /** Removes the codes that expired by `before`, used or not; answers how many. */
  removeExpired(familyId: string, before: Date): number;
}

/** An assistant's tokens; ending its connection deletes them all. */
export interface AssistantTokenRepository {
  add(token: AssistantToken): void;
  /** The token whatever its state, so a replaced one used late is caught. */
  find(
    familyId: string,
    kind: AssistantTokenKind,
    tokenHash: Uint8Array,
  ): AssistantToken | undefined;
  /** Marks every refresh token of the connection not replaced yet as replaced at `now`. */
  replaceRefreshTokens(familyId: string, connectionId: string, now: Date): void;
  /** Whether the connection still has a token, replaced ones included. */
  hasAny(familyId: string, connectionId: string): boolean;
  /** Removes the tokens that expired by `now`; answers how many. */
  removeExpired(familyId: string, now: Date): number;
}

export interface AssistantSettingsRepository {
  /** The settings now: the defaults until an admin changed them. */
  current(familyId: string): AssistantSettings;
  change(
    familyId: string,
    settings: AssistantSettings,
    changed: { readonly by: string; readonly at: Date },
  ): void;
}
