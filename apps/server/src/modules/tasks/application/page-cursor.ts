/** Where a page newest first starts: after the row of `at`, ties broken by `id`. */
export interface PagePosition {
  readonly at: Date;
  readonly id: string;
}

/**
 * The opaque cursor of a position, base64url JSON, which Completed and the points history answer
 * as `nextCursor`.
 */
export function encodeCursor(position: PagePosition): string {
  return Buffer.from(JSON.stringify([position.at.getTime(), position.id])).toString("base64url");
}

/**
 * The position a cursor names; throws `invalid()` for one never answered, each list its own error.
 * Rewards' points history pages by it too.
 */
export function decodeCursor(cursor: string, invalid: () => Error): PagePosition {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(decoded) && decoded.length === 2) {
      const [at, id]: unknown[] = decoded;
      if (typeof at === "number" && Number.isSafeInteger(at) && typeof id === "string") {
        return { at: new Date(at), id };
      }
    }
  } catch {
    // Not base64url JSON: as invalid as any other made-up cursor.
  }
  throw invalid();
}
