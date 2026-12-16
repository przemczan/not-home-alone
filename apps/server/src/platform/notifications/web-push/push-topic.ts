import { createHash } from "node:crypto";

/** 24 bytes are 32 base64url characters, RFC 8030's longest `Topic`. */
const TOPIC_BYTES = 24;

/**
 * A push's RFC 8030 `Topic`, from its payload's tag: a push service that honours it keeps only the
 * newest waiting push per item (docs/notifications/spec.md#push-payload). Hashed, so the push
 * service never sees the tag's item id.
 */
export function topicOf(tag: string): string {
  return createHash("sha256")
    .update(tag, "utf8")
    .digest()
    .subarray(0, TOPIC_BYTES)
    .toString("base64url");
}
