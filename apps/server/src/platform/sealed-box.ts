import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * What a key derived from the secret key is for; each purpose has its own, so a value sealed for
 * one can't be opened as another.
 */
export type SecretKeyPurpose =
  | "totp-secret"
  | "enrolment"
  | "recovery-code"
  | "sso-client-secret"
  | "sso-flow"
  | "vapid"
  | "smtp-password"
  | "ai-provider-key"
  /** One module's own values, such as the calendar's outside links. */
  | `module/${string}`;

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** The first byte of a sealed value, so a later format can be told apart. */
const FORMAT_VERSION = 1;

/** The purpose's own key, by HKDF-SHA256 from the secret key. */
export function derivedKey(secretKey: Uint8Array, purpose: SecretKeyPurpose): Buffer {
  return Buffer.from(
    hkdfSync("sha256", secretKey, Buffer.alloc(0), `nothomealone/${purpose}`, KEY_BYTES),
  );
}

/**
 * AES-256-GCM under one purpose's key. A sealed value is `version | iv | ciphertext | tag`, bound to
 * a context, such as the member it belongs to, so it opens only in that context.
 */
export class SealedBox {
  readonly #key: Buffer;

  constructor(secretKey: Uint8Array, purpose: SecretKeyPurpose) {
    this.#key = derivedKey(secretKey, purpose);
  }

  seal(plain: Uint8Array, context: string): Buffer {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", this.#key, iv);
    cipher.setAAD(Buffer.from(context, "utf8"));
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([Buffer.from([FORMAT_VERSION]), iv, ciphertext, cipher.getAuthTag()]);
  }

  /** The plain value, or null when the value was changed, sealed under another key or context. */
  open(sealed: Uint8Array, context: string): Buffer | null {
    if (sealed.length < 1 + IV_BYTES + TAG_BYTES || sealed[0] !== FORMAT_VERSION) return null;
    const iv = sealed.subarray(1, 1 + IV_BYTES);
    const tag = sealed.subarray(sealed.length - TAG_BYTES);
    const ciphertext = sealed.subarray(1 + IV_BYTES, sealed.length - TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", this.#key, iv);
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    try {
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      return null;
    }
  }
}

/** HMAC-SHA256 under one purpose's key, for values stored only as their MAC. */
export class KeyedHash {
  readonly #key: Buffer;

  constructor(secretKey: Uint8Array, purpose: SecretKeyPurpose) {
    this.#key = derivedKey(secretKey, purpose);
  }

  hashOf(value: string): Buffer {
    return createHmac("sha256", this.#key).update(value, "utf8").digest();
  }
}
