import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { feedTokenPattern } from "@nothomealone/contracts";
import type { FeedSecrets, MadeFeedToken, ParsedFeedToken } from "../../ports/feed-secrets.ts";

/** The public id's alphabet and length: 36^12 ids, enough that two links never share one. */
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;

/** 256 bits, base64url: 43 characters. */
const SECRET_BYTES = 32;

const ICS_SUFFIX = ".ics";

/**
 * Feed secrets from the system's CSPRNG. Only the secret's SHA-256 is kept: the secret has 256
 * bits, so a slow hash adds nothing, and a database copy alone opens no feed
 * (docs/calendar/decisions/0013-ical-feed-as-built.md).
 */
export class CryptoFeedSecrets implements FeedSecrets {
  make(): MadeFeedToken {
    const id = Array.from({ length: ID_LENGTH }, () =>
      ID_ALPHABET.charAt(randomInt(ID_ALPHABET.length)),
    ).join("");
    const secret = randomBytes(SECRET_BYTES).toString("base64url");
    return { id, token: `${id}_${secret}`, secretHash: sha256(secret) };
  }

  parse(token: string): ParsedFeedToken | undefined {
    if (!feedTokenPattern.test(token)) return undefined;
    const bare = token.endsWith(ICS_SUFFIX) ? token.slice(0, -ICS_SUFFIX.length) : token;
    // The id has no `_`, so the first one ends it; the secret's own may follow.
    const separator = bare.indexOf("_");
    return { id: bare.slice(0, separator), secret: bare.slice(separator + 1) };
  }

  matches(secret: string, secretHash: Uint8Array): boolean {
    const hash = sha256(secret);
    return hash.length === secretHash.length && timingSafeEqual(hash, secretHash);
  }
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}
