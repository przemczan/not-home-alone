import { createECDH, hkdfSync } from "node:crypto";
import { derivedKey } from "../../sealed-box.ts";

/** The server's VAPID key pair (RFC 8292), which push services know the server's pushes by. */
export interface VapidKeys {
  /** The uncompressed P-256 public key, 65 bytes, base64url: the browser's applicationServerKey. */
  readonly publicKey: string;
  /** The P-256 private scalar, 32 bytes, base64url. */
  readonly privateKey: string;
  /** Who sends the pushes, which a push service may contact: the instance's origin. */
  readonly subject: string;
}

const SCALAR_BYTES = 32;
/** Far more tries than ever needed: about one derived value in 2^32 is past the curve's order. */
const MAX_DERIVATIONS = 16;

/**
 * Derives the VAPID key pair from the secret key, so it is the same on every start and after a
 * restore, and is stored nowhere (docs/notifications/decisions/0005-web-push.md). A derived value
 * that isn't a valid P-256 scalar is derived again with a counter.
 */
export function deriveVapidKeys(secretKey: Uint8Array, origin: string): VapidKeys {
  const seed = derivedKey(secretKey, "vapid");
  for (let counter = 0; counter < MAX_DERIVATIONS; counter += 1) {
    const scalar =
      counter === 0
        ? seed
        : Buffer.from(
            hkdfSync("sha256", seed, Buffer.alloc(0), `counter/${String(counter)}`, SCALAR_BYTES),
          );
    const ecdh = createECDH("prime256v1");
    try {
      ecdh.setPrivateKey(scalar);
    } catch {
      continue;
    }
    return {
      publicKey: ecdh.getPublicKey().toString("base64url"),
      privateKey: scalar.toString("base64url"),
      subject: origin,
    };
  }
  throw new Error("No valid VAPID key could be derived from the secret key");
}
