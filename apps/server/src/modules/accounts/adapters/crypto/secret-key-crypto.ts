import { KeyedHash, SealedBox } from "../../../../platform/sealed-box.ts";
import type { RecoveryCodeHasher, SecretSealer } from "../../ports/second-factor-crypto.ts";

/**
 * Seals with AES-256-GCM under a key of the instance's secret key
 * (docs/installation/decisions/0008-secret-key-in-archives.md): `totp-secret` for the secrets kept
 * in the database, `enrolment` for the enrolment tokens a browser holds for 15 minutes,
 * `sso-client-secret` for SSO providers' client secrets and `sso-flow` for an SSO flow's PKCE code
 * verifier, so none opens as another.
 */
export class SecretKeySealer implements SecretSealer {
  readonly #box: SealedBox;

  constructor(
    secretKey: Uint8Array,
    purpose: "totp-secret" | "enrolment" | "sso-client-secret" | "sso-flow",
  ) {
    this.#box = new SealedBox(secretKey, purpose);
  }

  seal(plain: Uint8Array, context: string): Buffer {
    return this.#box.seal(plain, context);
  }

  open(sealed: Uint8Array, context: string): Buffer | null {
    return this.#box.open(sealed, context);
  }
}

/**
 * HMAC-SHA256 under the secret key's `recovery-code` key: a database read alone can't test guesses
 * against the stored codes.
 */
export class SecretKeyRecoveryCodeHasher implements RecoveryCodeHasher {
  readonly #hash: KeyedHash;

  constructor(secretKey: Uint8Array) {
    this.#hash = new KeyedHash(secretKey, "recovery-code");
  }

  hashOf(normalizedCode: string): Buffer {
    return this.#hash.hashOf(normalizedCode);
  }
}
